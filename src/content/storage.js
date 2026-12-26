/**
 * @fileoverview Instagram Unfollow Radar - Storage Layer
 * @description Account-aware storage operations for automation and watchlist data.
 *   Functions either populate a state object or persist specific counters.
 *   No fetch calls, no DOM access.
 * @version 2.0.0
 */

const IGRadarStorage = (function() {
    'use strict';

    const SK = Constants.STORAGE_KEYS;
    let runCheckpointQueue = Promise.resolve();
    let runActivityQueue = Promise.resolve();

    /**
     * Reads all persisted values into the provided mutable state object.
     * Resets the session counter when the 24-hour window has elapsed.
     *
     * @param {Object} state - the content script's central state object
     * @returns {Promise<Object>} the same state object, now populated
     */
    async function loadState(state) {
        const keys = [
            SK.SESSION_COUNT, SK.SESSION_START, SK.TOTAL_UNFOLLOWED,
            SK.LAST_RUN,
            SK.KEYWORDS,      SK.WHITELIST,      SK.DRY_RUN_MODE,
            SK.UNDO_QUEUE,
            SK.UNFOLLOW_STATS, SK.UNFOLLOW_HISTORY,
            SK.IS_PREMIUM,    SK.LICENSE_KEY,    SK.LICENSE_EMAIL
        ];

        const data = await IGRadarAccountStorage.get(keys);
        const now  = Date.now();

        const sessionExpired =
            data[SK.SESSION_START] &&
            (now - data[SK.SESSION_START]) > Constants.TIMING.SESSION_DURATION;

        if (sessionExpired) {
            state.sessionCount = 0;
            await IGRadarAccountStorage.set({ [SK.SESSION_COUNT]: 0, [SK.SESSION_START]: now });
        } else {
            state.sessionCount = data[SK.SESSION_COUNT] || 0;
        }

        state.totalUnfollowed = data[SK.TOTAL_UNFOLLOWED] || 0;
        state.keywords        = data[SK.KEYWORDS]         || [];
        state.whitelist       = data[SK.WHITELIST]        || {};
        state.dryRunMode      = data[SK.DRY_RUN_MODE]     || false;
        state.undoQueue       = data[SK.UNDO_QUEUE]       || [];
        state.isPremium       = data[SK.IS_PREMIUM]       || false;
        state.licenseKey      = data[SK.LICENSE_KEY]      || null;
        state.licenseEmail    = data[SK.LICENSE_EMAIL]    || null;

        // Initialise missing records so downstream reads never see undefined
        if (!data[SK.SESSION_START]) {
            await IGRadarAccountStorage.set({ [SK.SESSION_START]: now });
        }
        if (!data[SK.UNFOLLOW_STATS]) {
            await IGRadarAccountStorage.set({ [SK.UNFOLLOW_STATS]: { daily: {} } });
        }
        if (!data[SK.UNFOLLOW_HISTORY]) {
            await IGRadarAccountStorage.set({ [SK.UNFOLLOW_HISTORY]: [] });
        }

        return state;
    }

    /**
     * Persists session counters, last-run timestamp, and the undo queue.
     * @param {Object} params
     * @param {number} params.sessionCount
     * @param {number} params.totalUnfollowed
     * @param {Array}  params.undoQueue
     */
    async function saveSessionProgress({ sessionCount, totalUnfollowed, undoQueue }) {
        await IGRadarAccountStorage.set({
            [SK.SESSION_COUNT]:    sessionCount,
            [SK.TOTAL_UNFOLLOWED]: totalUnfollowed,
            [SK.LAST_RUN]:         new Date().toISOString(),
            [SK.UNDO_QUEUE]:       undoQueue
        });
    }

    /**
     * Increments the unfollowed-today counter inside the daily stats record.
     */
    async function updateDailyStats() {
        const today  = new Date().toISOString().split('T')[0];
        const data   = await IGRadarAccountStorage.get([SK.UNFOLLOW_STATS]);
        const stats  = data[SK.UNFOLLOW_STATS] || { daily: {} };
        if (!stats.daily[today]) {
            stats.daily[today] = { unfollowed: 0, timestamp: Date.now() };
        }
        stats.daily[today].unfollowed++;
        await IGRadarAccountStorage.set({ [SK.UNFOLLOW_STATS]: stats });
    }

    /**
     * Appends an entry to the unfollow history and prunes entries older than
     * the configured retention window.
     * @param {string} username
     * @param {string} reason
     */
    async function addToHistory(username, reason) {
        const data    = await IGRadarAccountStorage.get([SK.UNFOLLOW_HISTORY]);
        const history = data[SK.UNFOLLOW_HISTORY] || [];
        history.push({ username, date: new Date().toISOString(), reason });
        const cutoff  = Date.now() - Constants.LIMITS.HISTORY_RETENTION_DAYS * 86400000;
        const trimmed = history.filter(item => new Date(item.date).getTime() > cutoff);
        await IGRadarAccountStorage.set({ [SK.UNFOLLOW_HISTORY]: trimmed });
    }

    async function getRateLimit(userId) {
        const data = await IGRadarAccountStorage.get(SK.RATE_LIMIT_UNTIL, userId);
        const limit = data[SK.RATE_LIMIT_UNTIL];
        return typeof limit === 'number' ? { until: limit } : limit || null;
    }

    async function saveRateLimit(details, userId) {
        await IGRadarAccountStorage.set({ [SK.RATE_LIMIT_UNTIL]: details }, userId);
    }

    async function getRunCheckpoint(scanOnly = false, userId) {
        const key = scanOnly ? SK.SCAN_CHECKPOINT : SK.RUN_CHECKPOINT;
        const data = await IGRadarAccountStorage.get(key, userId);
        return data[key] || null;
    }

    function saveRunCheckpoint(checkpoint, scanOnly = false) {
        const key = scanOnly ? SK.SCAN_CHECKPOINT : SK.RUN_CHECKPOINT;
        const userId = checkpoint.userId;
        runCheckpointQueue = runCheckpointQueue.catch(err => {
            console.warn('[IGRadar] Previous checkpoint write failed:', err);
        }).then(() => IGRadarAccountStorage.set({
            [key]: { ...checkpoint, updatedAt: Date.now() }
        }, userId));
        return runCheckpointQueue;
    }

    async function clearRunCheckpoint(scanOnly = false, userId = IGRadarAccountStorage.getScope()) {
        await runCheckpointQueue.catch(() => {});
        await IGRadarAccountStorage.remove(scanOnly ? SK.SCAN_CHECKPOINT : SK.RUN_CHECKPOINT, userId);
    }

    async function saveScanSnapshot(candidates, userId) {
        await IGRadarAccountStorage.set({
            [SK.SCAN_SNAPSHOT]: { candidates, completedAt: Date.now() }
        }, userId);
    }

    /**
     * Compares the follower list of a completed scan with the previous completed
     * one, then makes it the new baseline. Accounts are matched by ID, so a
     * username change is not reported. Callers must never pass a partial list.
     *
     * @param {Array<[string, string]>} followers - [id, username] pairs
     * @param {string} userId
     */
    async function saveFollowerScan(followers, userId) {
        const data = await IGRadarAccountStorage.get(SK.FOLLOWER_BASELINE, userId);
        const previous = data[SK.FOLLOWER_BASELINE];
        const known = Object.entries(previous?.followers || {});
        // An empty answer after a filled list is far more likely a bad response.
        if (!followers.length && known.length) return;

        const current = Object.fromEntries(followers);
        const until = Date.now();
        const result = {
            since: previous?.completedAt ?? null,
            until,
            usernames: known.filter(([id]) => !Object.hasOwn(current, id)).map(([, name]) => name),
            baselineSaved: true
        };
        try {
            await IGRadarAccountStorage.set({
                [SK.FOLLOWER_BASELINE]: { completedAt: until, followers: current },
                [SK.LOST_FOLLOWERS]: result
            }, userId);
        } catch (err) {
            // Usually the storage quota. The old baseline stays valid for the next scan.
            console.warn('[IGRadar] Could not save the follower baseline:', err);
            await IGRadarAccountStorage.set({
                [SK.LOST_FOLLOWERS]: { ...result, baselineSaved: false }
            }, userId);
        }
    }

    async function getWhitelist(userId) {
        const data = await IGRadarAccountStorage.get(SK.WHITELIST, userId);
        return data[SK.WHITELIST] || {};
    }

    async function getRunActivity() {
        const data = await IGRadarAccountStorage.get([SK.RUN_ACTIVITY]);
        return data[SK.RUN_ACTIVITY] || [];
    }

    function addRunActivity(entry) {
        runActivityQueue = runActivityQueue.catch(err => {
            console.warn('[IGRadar] Previous activity write failed:', err);
        }).then(async() => {
            const activity = await getRunActivity();
            activity.push(entry);
            await IGRadarAccountStorage.set({
                [SK.RUN_ACTIVITY]: activity.slice(-Constants.LIMITS.MAX_USER_LIST_DISPLAY)
            });
        });
        return runActivityQueue;
    }

    async function clearRunActivity() {
        await runActivityQueue.catch(() => {});
        await IGRadarAccountStorage.remove(SK.RUN_ACTIVITY);
    }

    async function saveApiDiagnostic(error) {
        const diagnostic = {
            code: String(error && error.code || 'api_error').slice(0, 64),
            endpoint: error && error.endpoint
                ? String(error.endpoint).slice(0, 64)
                : null,
            reason: error && error.reason ? String(error.reason).slice(0, 64) : null,
            status: Number.isInteger(error && error.status) ? error.status : null,
            timestamp: Date.now()
        };
        await IGRadarAccountStorage.set({ [SK.API_DIAGNOSTIC]: diagnostic });
        return diagnostic;
    }

    async function getApiDiagnostic() {
        const data = await IGRadarAccountStorage.get([SK.API_DIAGNOSTIC]);
        return data[SK.API_DIAGNOSTIC] || null;
    }

    /**
     * Persists Gumroad premium license information.
     * @param {boolean} isPremium
     * @param {string|null} licenseKey
     * @param {string|null} email - email from Gumroad purchase record
     */
    async function saveLicenseState(isPremium, licenseKey, email) {
        await IGRadarAccountStorage.set({
            [SK.IS_PREMIUM]:    isPremium,
            [SK.LICENSE_KEY]:   licenseKey,
            [SK.LICENSE_EMAIL]: email
        });
    }

    /**
     * @returns {Promise<Array>} watch-list entries (may be empty)
     */
    async function getWatchList() {
        const data = await IGRadarAccountStorage.get([SK.WATCH_LIST]);
        return data[SK.WATCH_LIST] || [];
    }

    /**
     * @param {Array} list - serialisable watch-list entry objects
     */
    async function saveWatchList(list) {
        await IGRadarAccountStorage.set({ [SK.WATCH_LIST]: list });
    }

    return {
        loadState,
        saveSessionProgress,
        updateDailyStats,
        addToHistory,
        getRateLimit,
        saveRateLimit,
        getRunCheckpoint,
        saveRunCheckpoint,
        clearRunCheckpoint,
        saveScanSnapshot,
        saveFollowerScan,
        getWhitelist,
        getRunActivity,
        addRunActivity,
        clearRunActivity,
        saveApiDiagnostic,
        getApiDiagnostic,
        saveLicenseState,
        getWatchList,
        saveWatchList
    };
})();
