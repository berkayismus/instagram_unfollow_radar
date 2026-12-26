const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function loadStorageStack(initial = {}, hooks = {}) {
    const stored = structuredClone(initial);
    const sandbox = {
        chrome: {
            storage: {
                local: {
                    async get(keys) {
                        const selected = Array.isArray(keys) ? keys : Object.keys(stored);
                        return Object.fromEntries(selected
                            .filter(key => stored[key] !== undefined)
                            .map(key => [key, structuredClone(stored[key])]));
                    },
                    async set(values) {
                        if (hooks.beforeSet) await hooks.beforeSet(values);
                        Object.assign(stored, structuredClone(values));
                    },
                    async remove(keys) {
                        for (const key of Array.isArray(keys) ? keys : [keys]) delete stored[key];
                    }
                }
            }
        },
        console
    };
    sandbox.window = sandbox;
    const context = vm.createContext(sandbox);
    for (const file of [
        'src/shared/constants.js',
        'src/shared/accountStorage.js',
        'src/content/storage.js'
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
    }
    return {
        constants: vm.runInContext('Constants', context),
        accountStorage: vm.runInContext('IGRadarAccountStorage', context),
        contentStorage: vm.runInContext('IGRadarStorage', context),
        stored
    };
}

function blankState() {
    return {};
}

test('real storage modules isolate operational data and share license state', async () => {
    const { constants, accountStorage, contentStorage } = loadStorageStack();
    const SK = constants.STORAGE_KEYS;

    accountStorage.setScope('account-a');
    await accountStorage.migrateLegacy();
    await accountStorage.set({
        [SK.KEYWORDS]: ['a-keyword'],
        [SK.IS_PREMIUM]: true
    });
    await contentStorage.saveSessionProgress({
        sessionCount: 3,
        totalUnfollowed: 7,
        undoQueue: [{ id: '1', username: 'a-user' }]
    });
    await contentStorage.saveWatchList([{ username: 'a-watch' }]);
    await contentStorage.saveRunCheckpoint({ version: 1, userId: 'account-a' });
    await contentStorage.saveRunCheckpoint({ phase: 'following', userId: 'account-a' }, true);
    await contentStorage.saveScanSnapshot([{ username: 'candidate' }], 'account-a');
    await contentStorage.addRunActivity({ username: 'a-processed', action: 'dry-run' });

    accountStorage.setScope('account-b');
    await accountStorage.migrateLegacy();
    const stateB = blankState();
    await contentStorage.loadState(stateB);

    assert.equal(stateB.sessionCount, 0);
    assert.equal(stateB.totalUnfollowed, 0);
    assert.equal(JSON.stringify(stateB.keywords), '[]');
    assert.equal(stateB.isPremium, true);
    assert.equal(JSON.stringify(await contentStorage.getWatchList()), '[]');
    assert.equal(await contentStorage.getRunCheckpoint(), null);
    assert.equal(await contentStorage.getRunCheckpoint(true), null);
    assert.equal((await accountStorage.get(SK.SCAN_SNAPSHOT))[SK.SCAN_SNAPSHOT], undefined);
    assert.equal(JSON.stringify(await contentStorage.getRunActivity()), '[]');

    accountStorage.setScope('account-a');
    const stateA = blankState();
    await contentStorage.loadState(stateA);

    assert.equal(stateA.sessionCount, 3);
    assert.equal(stateA.totalUnfollowed, 7);
    assert.equal(JSON.stringify(stateA.keywords), JSON.stringify(['a-keyword']));
    assert.equal(JSON.stringify(stateA.undoQueue), JSON.stringify([{ id: '1', username: 'a-user' }]));
    assert.equal(JSON.stringify(await contentStorage.getWatchList()), JSON.stringify([{ username: 'a-watch' }]));
    assert.equal((await contentStorage.getRunCheckpoint()).userId, 'account-a');
    assert.equal((await contentStorage.getRunCheckpoint(true)).phase, 'following');
    assert.equal((await accountStorage.get(SK.SCAN_SNAPSHOT))[SK.SCAN_SNAPSHOT].candidates[0].username, 'candidate');
    assert.equal((await contentStorage.getRunActivity())[0].username, 'a-processed');
});

test('legacy values flow through migration into the real content state once', async () => {
    const { constants, accountStorage, contentStorage, stored } = loadStorageStack({
        igSessionCount: 4,
        igTotalUnfollowed: 9,
        igKeywords: ['legacy-keyword'],
        igTestComplete: true
    });
    const SK = constants.STORAGE_KEYS;
    accountStorage.setScope('legacy-account');

    assert.equal(await accountStorage.migrateLegacy(), true);
    const state = blankState();
    await contentStorage.loadState(state);

    assert.equal(state.sessionCount, 4);
    assert.equal(state.totalUnfollowed, 9);
    assert.equal(JSON.stringify(state.keywords), JSON.stringify(['legacy-keyword']));
    assert.equal(stored[SK.SESSION_COUNT], undefined);
    assert.equal(stored.igTestComplete, undefined);
    assert.equal(await accountStorage.migrateLegacy(), false);
});

test('processed-user activity is capped to the popup display limit', async () => {
    const { constants, accountStorage, contentStorage } = loadStorageStack();
    accountStorage.setScope('activity-account');

    for (let index = 0; index < constants.LIMITS.MAX_USER_LIST_DISPLAY + 5; index++) {
        await contentStorage.addRunActivity({ username: `user-${index}`, action: 'dry-run' });
    }

    const activity = await contentStorage.getRunActivity();
    assert.equal(activity.length, constants.LIMITS.MAX_USER_LIST_DISPLAY);
    assert.equal(activity[0].username, 'user-5');
});

test('checkpoint clear waits for an in-flight write and remains terminal', async () => {
    let releaseWrite;
    let signalWriteStarted;
    const writeStarted = new Promise(resolve => { signalWriteStarted = resolve; });
    const writeGate = new Promise(resolve => { releaseWrite = resolve; });
    const checkpointKey = 'igRunCheckpoint::account::race-account';
    const stack = loadStorageStack({}, {
        beforeSet: async values => {
            if (values[checkpointKey]) {
                signalWriteStarted();
                await writeGate;
            }
        }
    });
    stack.accountStorage.setScope('race-account');
    await stack.accountStorage.migrateLegacy();

    const save = stack.contentStorage.saveRunCheckpoint({
        version: 1,
        userId: 'race-account'
    });
    await writeStarted;
    const clear = stack.contentStorage.clearRunCheckpoint();
    releaseWrite();
    await Promise.all([save, clear]);

    assert.equal(await stack.contentStorage.getRunCheckpoint(), null);
});

test('API diagnostics are account-scoped and exclude response or user data', async () => {
    const { accountStorage, contentStorage } = loadStorageStack();
    accountStorage.setScope('diagnostic-a');
    const saved = await contentStorage.saveApiDiagnostic({
        code: 'invalid_response',
        endpoint: 'unfollow_fallback',
        reason: 'html_response',
        status: 200,
        username: 'must-not-be-stored',
        body: '<html>private response</html>'
    });

    assert.equal(saved.code, 'invalid_response');
    assert.equal(saved.endpoint, 'unfollow_fallback');
    assert.equal(saved.username, undefined);
    assert.equal(saved.body, undefined);

    accountStorage.setScope('diagnostic-b');
    assert.equal(await contentStorage.getApiDiagnostic(), null);

    accountStorage.setScope('diagnostic-a');
    const restored = await contentStorage.getApiDiagnostic();
    assert.equal(restored.reason, 'html_response');
    assert.equal(restored.status, 200);
});

test('completed scans report lost followers by ID, per account', async () => {
    const { constants, accountStorage, contentStorage } = loadStorageStack();
    const { FOLLOWER_BASELINE, LOST_FOLLOWERS } = constants.STORAGE_KEYS;
    const read = async (key, userId) => (await accountStorage.get(key, userId))[key];

    await contentStorage.saveFollowerScan([['1', 'stays'], ['2', 'leaves'], ['3', 'old_name']], 'a');
    const first = await read(LOST_FOLLOWERS, 'a');
    assert.equal(first.since, null);
    assert.equal(first.usernames.length, 0);

    await contentStorage.saveFollowerScan([['1', 'stays'], ['3', 'new_name'], ['4', 'joins']], 'a');
    const second = await read(LOST_FOLLOWERS, 'a');
    assert.deepEqual([...second.usernames], ['leaves']);
    assert.equal(second.since, first.until);

    assert.equal(await read(LOST_FOLLOWERS, 'b'), undefined);
    await contentStorage.saveFollowerScan([['9', 'other']], 'b');
    assert.equal((await read(LOST_FOLLOWERS, 'b')).since, null);

    await contentStorage.saveFollowerScan([], 'a');
    assert.deepEqual(await read(LOST_FOLLOWERS, 'a'), second, 'an empty answer is not a comparison');
    assert.deepEqual(Object.keys((await read(FOLLOWER_BASELINE, 'a')).followers), ['1', '3', '4']);
});

test('a full storage keeps the old follower baseline and still reports the comparison', async () => {
    let full = false;
    const { constants, accountStorage, contentStorage } = loadStorageStack({}, {
        beforeSet: async values => {
            if (full && Object.keys(values).some(key => key.startsWith('igFollowerBaseline'))) {
                throw new Error('QUOTA_BYTES quota exceeded');
            }
        }
    });
    const { FOLLOWER_BASELINE, LOST_FOLLOWERS } = constants.STORAGE_KEYS;
    accountStorage.setScope('a');
    await contentStorage.saveFollowerScan([['1', 'one'], ['2', 'two']], 'a');
    full = true;
    await contentStorage.saveFollowerScan([['1', 'one']], 'a');

    const data = await accountStorage.get([FOLLOWER_BASELINE, LOST_FOLLOWERS]);
    assert.deepEqual(Object.keys(data[FOLLOWER_BASELINE].followers), ['1', '2']);
    assert.deepEqual([...data[LOST_FOLLOWERS].usernames], ['two']);
    assert.equal(data[LOST_FOLLOWERS].baselineSaved, false);
});
