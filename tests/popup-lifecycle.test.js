const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function loadScanUI(stored = {}, { scope = null, messages = [] } = {}) {
    const elements = new Map();
    const makeElement = () => ({
        children: [],
        dataset: {},
        style: {},
        classList: { add() {}, toggle() {} },
        get parentElement() { return this.parent ||= makeElement(); },
        handlers: {},
        addEventListener(name, handler) { this.handlers[name] = handler; },
        querySelectorAll(selector) {
            return this.children.flatMap(child => {
                if (selector === '[data-whitelist-remove]' && Object.hasOwn(child.dataset, 'whitelistRemove')) {
                    return [child];
                }
                return child.querySelectorAll(selector);
            });
        },
        focus() {},
        setAttribute(name, value) { this[name] = value; },
        appendChild(child) { this.children.push(child); },
        append(...children) { this.children.push(...children); },
        replaceChildren(fragment) { this.children = fragment?.children || []; }
    });
    let now = Date.now();
    let tick;
    const chartData = [];
    const context = vm.createContext({
        Chartist: { Line: class { constructor(_element, data) { chartData.push(data); } } },
        Date: class extends Date { static now() { return now; } },
        setInterval: callback => { tick = callback; return 1; },
        clearInterval() {},
        document: {
            querySelectorAll: () => [],
            querySelector: makeElement,
            getElementById(id) {
                if (!elements.has(id)) elements.set(id, makeElement());
                return elements.get(id);
            },
            createElement: makeElement,
            createDocumentFragment: makeElement
        },
        IGRadarAccountStorage: {
            get: async () => structuredClone(stored),
            set: async values => Object.assign(stored, structuredClone(values)),
            remove: async keys => { for (const key of keys) delete stored[key]; },
            getScope: () => scope
        },
        chrome: {
            tabs: {
                async sendMessage(_tab, message) {
                    messages.push(message);
                    return { success: true };
                },
                async create(options) { messages.push(options); }
            }
        },
        confirm: () => true,
        I18n: {
            t: (key, { count, time, date } = {}) => String(count ?? time ?? date ?? key),
            getLocale: () => 'en'
        },
        fetch: async () => assert.fail('preview tried to make a network request')
    });
    for (const file of [
        'src/shared/constants.js', 'src/content/filters.js', 'src/popup/ui.js', 'src/popup/events.js'
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
    }
    const ui = vm.runInContext('IGRadarUI', context);
    ui.cacheElements();
    const events = vm.runInContext('IGRadarEvents', context);
    return { ui, events, chartData, advance(milliseconds) { now += milliseconds; tick?.(); } };
}

test('saved preview shows and filters local results without sending a request', async () => {
    const stored = {
        igScanSnapshot: {
            completedAt: Date.UTC(2026, 11, 6, 11, 26, 29),
            candidates: [
                { username: 'visible', fullName: 'Visible' },
                { username: 'filtered', fullName: 'Filter Match' }
            ]
        }
    };
    const { ui } = loadScanUI(stored);
    await ui.loadScanResults();
    assert.equal(ui.el.scanResults.hidden, false);
    assert.equal(ui.el.scanSummaryCount.textContent, '2');
    assert.match(ui.el.scanSummaryDate.textContent, /\b\d{1,2}:\d{2}\b/);
    assert.doesNotMatch(ui.el.scanSummaryDate.textContent, /\d{1,2}:\d{2}:\d{2}/);
    ui.setRunning(true, true);
    assert.equal(ui.el.scanResults.hidden, false);
    assert.equal(ui.el.stopLabel.textContent, 'scan.stop');
    ui.setRunning(false);

    stored.igKeywords = ['filter match'];
    await ui.loadScanResults();
    assert.equal(ui.el.scanSummaryCount.textContent, '1');
    assert.equal(ui.el.scanUsers.children[0].children[1].textContent, '@visible');
    assert.equal(stored.igScanSnapshot.candidates.length, 2);
});

test('refresh stays available for reconnecting and unlocks when the wait expires', () => {
    const { ui, advance } = loadScanUI();
    ui.setInstagramTab(false);
    assert.equal(ui.el.refreshScanBtn.disabled, false);
    assert.equal(ui.el.refreshScanLabel.textContent, 'scan.openInstagram');
    ui.setInstagramTab(true);
    assert.equal(ui.el.refreshScanBtn.disabled, false);
    assert.equal(ui.el.startBtn.disabled, true);

    ui.handleRateLimitMessage({ until: Date.now() + 30000, httpStatus: 429, scanPaused: true });
    assert.equal(ui.el.refreshScanBtn.disabled, true);
    assert.match(ui.el.rateLimitCountdown.textContent, /^0:[23][0-9]$/);
    advance(31000);
    assert.equal(ui.el.refreshScanBtn.disabled, false);
    assert.equal(ui.el.refreshScanLabel.textContent, 'scan.resume');
    assert.equal(ui.el.rateLimitCountdown.textContent, 'scan.manualRetry');
});

test('first scan is read-only and automation needs a separate confirmation', async () => {
    const stored = {};
    const messages = [];
    const { ui, events } = loadScanUI(stored, { scope: 'self', messages });
    events.setCurrentTab({ id: 7, url: 'https://www.instagram.com/' });
    events.setup();
    ui.setInstagramTab(true);
    await ui.loadScanResults();
    assert.equal(ui.el.unfollowOptions.hidden, true);
    assert.equal(ui.el.refreshScanLabel.textContent, 'scan.start');
    await ui.el.refreshScanBtn.handlers.click();
    assert.deepEqual(JSON.parse(JSON.stringify(messages)), [
        { action: 'START', scanOnly: true, confirmedUnfollow: false }
    ]);

    stored.igScanSnapshot = {
        completedAt: Date.now(),
        candidates: [{ username: 'candidate', fullName: '' }]
    };
    ui.setRunning(false);
    await ui.loadScanResults();
    assert.equal(ui.el.unfollowOptions.hidden, false);
    ui.el.startBtn.handlers.click();
    assert.equal(ui.el.unfollowConfirmation.hidden, false);
    assert.equal(messages.length, 1);
    ui.el.cancelUnfollowBtn.handlers.click();
    assert.equal(ui.el.unfollowConfirmation.hidden, true);
    assert.equal(messages.length, 1);
    ui.el.startBtn.handlers.click();
    await ui.el.confirmUnfollowBtn.handlers.click();
    assert.deepEqual(JSON.parse(JSON.stringify(messages[1])), {
        action: 'START', scanOnly: false, confirmedUnfollow: true
    });
});

test('off Instagram the primary action opens Instagram without starting a scan', async () => {
    const messages = [];
    const { ui, events } = loadScanUI({}, { messages });
    events.setCurrentTab({ id: 7, url: 'https://example.test/' });
    events.setup();
    ui.setInstagramTab(false);
    await ui.el.refreshScanBtn.handlers.click();
    assert.deepEqual(JSON.parse(JSON.stringify(messages)), [{ url: 'https://www.instagram.com/' }]);
});

test('result rows can be protected and then returned to the candidate list', async () => {
    const stored = { igScanSnapshot: {
        completedAt: Date.now(),
        candidates: [
            { username: 'keep_first', fullName: '' },
            { username: 'keep_second', fullName: '' }
        ]
    } };
    const messages = [];
    const { ui } = loadScanUI(stored, { scope: 'self', messages });
    ui.setInstagramTab(true);
    await ui.loadScanResults();
    const buttons = ui.el.scanUsers.children.map(row => row.children[2]);
    assert.ok(buttons.every(button => button.textContent === 'scan.addWhitelist'));
    await Promise.all(buttons.map(button => button.handlers.click()));

    assert.deepEqual(Object.keys(stored.igWhitelist), ['keep_first', 'keep_second']);
    assert.equal(ui.el.scanSummaryCount.textContent, '0');
    assert.equal(ui.el.scanUsers.children.length, 2);
    assert.ok(ui.el.scanUsers.children.every(row =>
        !row.children[2].disabled && row.children[2].textContent === 'scan.whitelisted'
    ));
    assert.equal(ui.el.confirmUnfollowBtn.disabled, true);

    const removeButton = ui.el.scanUsers.children[0].children[2];
    assert.equal(removeButton.title, 'scan.removeWhitelist');
    ui.setRunning(true, false);
    assert.equal(removeButton.disabled, true);
    await removeButton.handlers.click();
    assert.deepEqual(Object.keys(stored.igWhitelist), ['keep_first', 'keep_second']);

    ui.setRunning(true, true);
    assert.equal(removeButton.disabled, false);
    await removeButton.handlers.click();
    ui.setRunning(false);
    assert.deepEqual(Object.keys(stored.igWhitelist), ['keep_second']);
    assert.equal(ui.el.scanSummaryCount.textContent, '1');
    assert.equal(ui.el.scanUsers.children[0].children[2].textContent, 'scan.addWhitelist');
    assert.equal(ui.el.confirmUnfollowBtn.disabled, false);
    assert.deepEqual(messages, []);
});

test('history chart shows one localized date a week and ends with today', async () => {
    const { ui, chartData } = loadScanUI();
    await ui.renderChart();
    const { labels, series } = chartData.at(-1);
    assert.equal(labels.length, 30);
    assert.equal(series[0].length, 30);
    assert.deepEqual(
        Array.from(labels.keys()).filter(index => labels[index]),
        [1, 8, 15, 22, 29]
    );
    assert.equal(labels[29], new Date().toLocaleDateString('en', { day: 'numeric', month: 'numeric' }));
});

test('lost followers show every comparison state and are cleared by a reset', async () => {
    const stored = {};
    const { ui, events } = loadScanUI(stored, { scope: 'self' });
    events.setup();
    await ui.loadScanResults();
    assert.equal(ui.el.lostFollowers.hidden, true);

    const show = async result => {
        stored.igLostFollowers = result;
        await ui.loadScanResults();
        return ui.el.lostFollowersSummary.textContent;
    };
    stored.igScanSnapshot = { completedAt: Date.now(), candidates: [] };
    assert.equal(await show(undefined), 'lost.pending');
    assert.equal(ui.el.lostFollowers.hidden, false);
    const until = Date.now();
    assert.equal(await show({ since: null, until, usernames: [], baselineSaved: true }), 'lost.baseline');
    assert.equal(await show({ since: 1, until, usernames: [], baselineSaved: true }), '0');
    assert.equal(ui.el.lostFollowersNote.hidden, true);
    assert.equal(await show({ since: 1, until, usernames: ['gone'], baselineSaved: false }), '1');
    assert.equal(ui.el.lostFollowersNote.hidden, false);
    assert.equal(ui.el.lostFollowersStorage.hidden, false);
    assert.equal(ui.el.lostFollowersList.children[0].children[1].textContent, '@gone');

    stored.igFollowerBaseline = { completedAt: 1, followers: { 1: 'one' } };
    await ui.el.resetBtn.handlers.click();
    assert.equal(stored.igFollowerBaseline, undefined);
    assert.equal(stored.igLostFollowers, undefined);
    assert.equal(ui.el.lostFollowersSummary.textContent, 'lost.pending');
    assert.equal(ui.el.lostFollowersList.children.length, 0);
});

test('review card appears only after a complete scan and either answer ends it for good', async () => {
    for (const openStore of [true, false]) {
        const stored = {};
        const messages = [];
        const { ui, events } = loadScanUI(stored, { scope: 'self', messages });
        events.setup();
        ui.setInstagramTab(true);
        await ui.loadScanResults();
        assert.equal(ui.el.reviewPrompt.hidden, true);

        stored.igScanSnapshot = { completedAt: Date.now(), candidates: [] };
        ui.handleStatusUpdate({ status: 'started', scanOnly: true });
        await ui.loadScanResults();
        assert.equal(ui.el.reviewPrompt.hidden, true);
        for (const interrupted of [
            { status: 'stopped', scanPaused: true },
            { status: 'rate_limit', scanPaused: true },
            { status: 'error', message: 'network_error' }
        ]) {
            ui.handleStatusUpdate(interrupted);
            assert.equal(ui.el.reviewPrompt.hidden, true, interrupted.status);
        }
        ui.handleStatusUpdate({ status: 'started', scanOnly: true });
        ui.handleStatusUpdate({ status: 'completed', scanOnly: true });
        await ui.loadScanResults();
        assert.equal(ui.el.reviewPrompt.hidden, false);

        const reopened = loadScanUI(stored, { scope: 'self' });
        await reopened.ui.loadScanResults();
        assert.equal(reopened.ui.el.reviewPrompt.hidden, false);

        await ui.el[openStore ? 'openReviewBtn' : 'dismissReviewBtn'].handlers.click();
        assert.equal(ui.el.reviewPrompt.hidden, true);
        assert.equal(stored.igReviewPromptAnswered, true);
        assert.equal(messages.length, openStore ? 1 : 0);
        if (openStore) assert.match(messages[0].url, /^https:\/\/chromewebstore\.google\.com\/.+\/reviews$/);

        const later = loadScanUI(stored, { scope: 'other-account' });
        await later.ui.loadScanResults();
        assert.equal(later.ui.el.reviewPrompt.hidden, true);
    }
});

async function loadPopup(statusResponse, {
    revalidate = async () => ({}), getStatus = async () => statusResponse
} = {}) {
    let domReady;
    let runtimeListener;
    const calls = [];
    const ui = {
        el: { startBtn: { disabled: false } },
        cacheElements: () => calls.push(['cacheElements']),
        loadTheme: async () => calls.push(['loadTheme']),
        loadStats: async () => calls.push(['loadStats']),
        loadKeywords: async () => calls.push(['loadKeywords']),
        loadWhitelist: async () => calls.push(['loadWhitelist']),
        loadScanResults: async () => calls.push(['loadScanResults']),
        loadUndoQueue: async () => calls.push(['loadUndoQueue']),
        loadProcessedUsers: async () => calls.push(['loadProcessedUsers']),
        renderPremiumStatus: (...args) => calls.push(['renderPremiumStatus', ...args]),
        switchTab: tab => calls.push(['switchTab', tab]),
        handleStatusUpdate: data => calls.push(['handleStatusUpdate', data]),
        setRunning: running => calls.push(['setRunning', running]),
        setInstagramTab: available => calls.push(['setInstagramTab', available]),
        updateStatus: (...args) => calls.push(['updateStatus', ...args]),
        handleRateLimitMessage: data => calls.push(['handleRateLimitMessage', data]),
        addUserToList: (...args) => calls.push(['addUserToList', ...args])
    };
    const constants = {
        ACTIONS: { GET_STATUS: 'GET_STATUS', UPDATE_LICENSE: 'UPDATE_LICENSE' },
        MESSAGE_TYPES: {
            STATUS_UPDATE: 'STATUS_UPDATE',
            RATE_LIMIT_HIT: 'RATE_LIMIT_HIT',
            USER_PROCESSED: 'USER_PROCESSED'
        },
        STATUS: { RATE_LIMIT: 'rate_limit' },
        STORAGE_KEYS: {
            IS_PREMIUM: 'isPremium',
            LICENSE_KEY: 'licenseKey',
            LICENSE_EMAIL: 'licenseEmail',
            POPUP_ACTIVE_TAB: 'popupActiveTab'
        },
        UI: { POPUP_TAB_IDS: ['main', 'filters', 'watch', 'stats', 'premium'] }
    };
    const context = vm.createContext({
        Constants: constants,
        IGRadarUI: ui,
        IGRadarEvents: {
            setCurrentTab: tab => calls.push(['setCurrentTab', tab.id]),
            setup: () => calls.push(['eventsSetup'])
        },
        IGRadarGumroadLicense: { revalidate },
        IGRadarAccountStorage: {
            setScope: userId => calls.push(['setScope', userId]),
            migrateLegacy: async () => calls.push(['migrateLegacy']),
            get: async keys => {
                if (keys.includes(constants.STORAGE_KEYS.POPUP_ACTIVE_TAB)) return {};
                return {
                    [constants.STORAGE_KEYS.IS_PREMIUM]: false,
                    [constants.STORAGE_KEYS.LICENSE_KEY]: null,
                    [constants.STORAGE_KEYS.LICENSE_EMAIL]: null
                };
            }
        },
        I18n: {
            init: async () => calls.push(['i18nInit']),
            t: key => key
        },
        chrome: {
            tabs: {
                query: async () => [{ id: 7, url: 'https://www.instagram.com/' }],
                sendMessage: async (_tabId, message) => {
                    calls.push(['tabMessage', message.action]);
                    if (message.action === constants.ACTIONS.GET_STATUS) return getStatus();
                    return { success: true };
                }
            },
            runtime: {
                onMessage: {
                    addListener: listener => {
                        runtimeListener = listener;
                        calls.push(['runtimeListener']);
                    }
                }
            }
        },
        document: {
            addEventListener: (event, listener) => {
                if (event === 'DOMContentLoaded') domReady = listener;
            }
        },
        console
    });

    vm.runInContext(fs.readFileSync(path.join(root, 'src/popup/popup.js'), 'utf8'), context);
    await domReady();
    return { calls, runtimeListener };
}

test('reopened popup restores the live run snapshot instead of showing ready', async () => {
    const statusData = {
        status: 'scanning',
        sessionCount: 3,
        totalUnfollowed: 8,
        queueSize: 12,
        totalScanned: 50
    };
    const popup = await loadPopup({
        success: true,
        isRunning: true,
        userId: 'self',
        statusData
    });

    assert.ok(popup.calls.some(call =>
        call[0] === 'handleStatusUpdate' && call[1] === statusData
    ));
    assert.ok(popup.calls.some(call => call[0] === 'setRunning' && call[1] === true));
    assert.equal(popup.calls.some(call =>
        call[0] === 'updateStatus' && String(call[2]).includes('status.ready')
    ), false);
});

test('popup subscribes to live messages before restoring processed users', async () => {
    const popup = await loadPopup({
        success: true,
        isRunning: false,
        userId: 'self',
        statusData: { status: 'stopped' }
    });
    const listenerIndex = popup.calls.findIndex(call => call[0] === 'runtimeListener');
    const activityIndex = popup.calls.findIndex(call => call[0] === 'loadProcessedUsers');

    assert.ok(listenerIndex !== -1 && activityIndex !== -1);
    assert.ok(listenerIndex < activityIndex);
    assert.ok(popup.calls.some(call => call[0] === 'setRunning' && call[1] === false));
});

test('processed-user messages received after reopen are appended immediately', async () => {
    const popup = await loadPopup({
        success: true,
        isRunning: true,
        userId: 'self',
        statusData: { status: 'scanning' }
    });

    popup.runtimeListener({
        type: 'USER_PROCESSED',
        data: { username: 'live-user', action: 'unfollowed', timestamp: 123 }
    });

    assert.ok(popup.calls.some(call =>
        JSON.stringify(call) === JSON.stringify([
            'addUserToList', 'live-user', 'unfollowed', 123
        ])
    ));
    assert.ok(popup.calls.some(call => call[0] === 'loadUndoQueue'));
});

test('reopened popup keeps a rate-limited run paused', async () => {
    const popup = await loadPopup({
        success: true,
        isRunning: true,
        userId: 'self',
        statusData: { status: 'rate_limit', remainingMinutes: 9 }
    });

    assert.ok(popup.calls.some(call =>
        call[0] === 'handleStatusUpdate' && call[1].status === 'rate_limit'
    ));
    assert.ok(popup.calls.some(call => call[0] === 'setRunning' && call[1] === false));
});

test('popup connects scan controls while the license check is still pending', async () => {
    let finishLicense;
    const pendingLicense = new Promise(resolve => { finishLicense = resolve; });
    const popup = await loadPopup({
        success: true, isRunning: false, userId: 'self', statusData: { status: 'ready' }
    }, { revalidate: () => pendingLicense });

    assert.ok(popup.calls.some(([name]) => name === 'eventsSetup'));
    assert.ok(popup.calls.some(([name, available]) => name === 'setInstagramTab' && available));
    assert.ok(!popup.calls.some(([name]) => name === 'renderPremiumStatus'));
    finishLicense({});
});

test('missing content script shows reconnect instructions and keeps refresh available', async () => {
    const popup = await loadPopup(null, {
        getStatus: async () => { throw new Error('Receiving end does not exist'); }
    });
    assert.ok(popup.calls.some(([name, , message]) =>
        name === 'updateStatus' && message.includes('scan.connectionUnavailable')
    ));
    assert.ok(popup.calls.some(([name, available]) => name === 'setInstagramTab' && available));
});
