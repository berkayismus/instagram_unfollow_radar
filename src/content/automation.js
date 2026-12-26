/**
 * @fileoverview Instagram Unfollow Radar - Automation Engine
 * @description Orchestrates the two-phase scan-and-unfollow loop.
 *   Depends on IGRadarAPI, IGRadarStorage, IGRadarFilters (loaded before this
 *   file) and the RateLimitError class defined in api.js.
 *
 *   Phase 1 — buildFollowerSet: page-by-page download of the full followers list.
 *   Phase 2 — mainLoop: page-by-page scan of the following list; processes the
 *             unfollowQueue between fetches with human-like random delays.
 * @version 2.0.0
 */

const IGRadarAutomation = (function() {
    'use strict';

    class IncompleteFollowerScanError extends Error {
        constructor() {
            super('Follower scan did not complete');
            this.name = 'IncompleteFollowerScanError';
            this.code = 'followers_scan_incomplete';
        }
    }

    class AccountChangedError extends Error {
        constructor() {
            super('Active Instagram account changed during automation');
            this.name = 'AccountChangedError';
            this.code = 'account_changed';
        }
    }

    function assertActiveAccount(state) {
        if (!state.runUserId) return;
        const currentUserId = IGRadarAPI.getCurrentUserId();
        if (!currentUserId || String(currentUserId) !== String(state.runUserId)) {
            throw new AccountChangedError();
        }
    }

    function stopForAPIError(err, state, sendStatus) {
        if (!err || !err.code) return false;
        state.isRunning = false;
        const details = { message: err.code };
        if (err.endpoint) details.apiEndpoint = err.endpoint;
        if (err.reason) details.apiReason = err.reason;
        if (err.status) details.httpStatus = err.status;
        IGRadarStorage.saveApiDiagnostic(err).catch(storageErr => {
            console.warn('[IGRadar] Failed to persist API diagnostic:', storageErr);
        });
        sendStatus(Constants.STATUS.ERROR, details);
        return true;
    }

    // ─── UTILITIES ────────────────────────────────────────────────────────────

    /**
     * Returns a Promise that resolves after a random delay within [min, max] ms.
     * @param {number} min
     * @param {number} max
     * @returns {Promise<void>}
     */
    function randomDelay(min, max) {
        const ms = Math.floor(Math.random() * (max - min + 1)) + min;
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function isUsableCheckpoint(checkpoint, state, userId) {
        return !!checkpoint &&
            checkpoint.version === 1 &&
            String(checkpoint.userId) === String(userId) &&
            (state.scanOnly || checkpoint.dryRunMode === state.dryRunMode) &&
            Date.now() - checkpoint.updatedAt <= Constants.TIMING.CHECKPOINT_MAX_AGE;
    }

    async function persistCheckpoint(state, changes = {}) {
        if (!state.isRunning) return false;
        state.runCheckpoint = {
            ...(state.runCheckpoint || {}),
            ...changes,
            version:      1,
            userId:       state.runUserId,
            dryRunMode:   state.dryRunMode
        };
        try {
            await IGRadarStorage.saveRunCheckpoint(state.runCheckpoint, state.scanOnly);
            return true;
        } catch (err) {
            console.warn('[IGRadar] Failed to persist run checkpoint:', err);
            return false;
        }
    }

    async function clearCheckpoint(state) {
        state.runCheckpoint = null;
        await IGRadarStorage.clearRunCheckpoint(state.scanOnly, state.runUserId);
    }

    /**
     * Followers are kept as an ID → username map. Names are only stored for list
     * scans, which compare them with the previous scan.
     */
    function followersToCheckpoint(followers, state) {
        return {
            followerIds: Array.from(followers.keys()),
            ...(state.scanOnly && { followerNames: Array.from(followers.values()) })
        };
    }

    function followersFromCheckpoint(checkpoint) {
        const names = checkpoint.followerNames || [];
        return new Map((checkpoint.followerIds || []).map((id, index) => [id, names[index]]));
    }

    /** The scan result is already saved here, so a failure must not lose it. */
    async function compareFollowers(followers, userId) {
        const entries = Array.from(followers);
        // Checkpoints written before 1.3.5 have no names; wait for the next full scan.
        if (entries.some(([, name]) => typeof name !== 'string')) return;
        try {
            await IGRadarStorage.saveFollowerScan(entries, userId);
        } catch (err) {
            console.warn('[IGRadar] Follower comparison failed:', err);
        }
    }

    async function publishProcessedUser(username, action) {
        const data = { username, action, timestamp: Date.now() };
        try {
            await IGRadarStorage.addRunActivity(data);
        } catch (err) {
            console.warn('[IGRadar] Failed to persist processed user:', err);
        }
        chrome.runtime.sendMessage({
            type: Constants.MESSAGE_TYPES.USER_PROCESSED,
            data
        });
    }

    // ─── RATE LIMIT ───────────────────────────────────────────────────────────

    async function handleRateLimit(error, phase, state, sendStatus) {
        if (!state.isRunning) return;
        const saved = await persistCheckpoint(state, { requiresManualResume: true });
        if (!state.isRunning) return;
        state.isRunning = false;
        sendStatus(Constants.STATUS.RATE_LIMIT, {
            ...error.rateLimit,
            phase,
            ...(state.scanOnly && { scanPaused: saved }),
            httpStatus: error.status
        });
    }

    // ─── SINGLE UNFOLLOW ──────────────────────────────────────────────────────

    /**
     * Executes one unfollow action, updates counters,
     * persists state, and broadcasts the result to the popup.
     *
     * @param {{ id: string, username: string }} user
     * @param {Object}      state
     * @param {Function}    sendStatus
     * @param {AbortSignal} [signal]
     * @returns {Promise<boolean>} true if the action succeeded
     */
    async function processUnfollow(user, state, sendStatus, signal) {
        const whitelist = await IGRadarStorage.getWhitelist(state.runUserId);
        if (!state.isRunning || signal?.aborted) return false;
        assertActiveAccount(state);
        if (IGRadarFilters.isWhitelisted(user.username, whitelist)) {
            await publishProcessedUser(user.username, 'skipped:whitelist');
            return false;
        }

        const ok = await IGRadarAPI.unfollowUser(user.id, signal);
        if (!ok) return false;

        state.sessionCount++;
        state.totalUnfollowed++;
        state.undoQueue.push({ id: user.id, username: user.username, timestamp: Date.now() });
        if (state.undoQueue.length > Constants.LIMITS.MAX_UNDO_QUEUE) state.undoQueue.shift();

        await IGRadarStorage.saveSessionProgress(state);
        await IGRadarStorage.updateDailyStats();
        await IGRadarStorage.addToHistory(user.username, Constants.USER_ACTIONS.UNFOLLOWED);

        sendStatus(Constants.STATUS.UNFOLLOWED, { username: user.username });
        await publishProcessedUser(user.username, Constants.USER_ACTIONS.UNFOLLOWED);
        return true;
    }

    // ─── PHASE 1 ──────────────────────────────────────────────────────────────

    /**
     * Downloads every page of the followers list and maps every PK to its username.
     * Reports progress via SCANNING status messages.
     *
     * @param {string}      userId
     * @param {Object}      state
     * @param {Function}    sendStatus
     * @returns {Promise<Map<string, string>>}
     */
    async function buildFollowerSet(userId, state, sendStatus, checkpoint) {
        const canResume   = checkpoint && checkpoint.phase === 'followers';
        const followerSet = canResume ? followersFromCheckpoint(checkpoint) : new Map();
        if (canResume && checkpoint.followersComplete) return followerSet;
        let cursor        = canResume ? checkpoint.followerCursor || null : null;
        const signal      = state.abortController && state.abortController.signal;

        do {
            if (!state.isRunning) break;
            assertActiveAccount(state);

            sendStatus(Constants.STATUS.SCANNING, {
                phase: 'buildingFollowers',
                followerCount: followerSet.size
            });

            const result = await IGRadarAPI.fetchFollowersPage(userId, cursor, signal);
            if (!result) throw new IncompleteFollowerScanError();
            if (cursor && result.nextCursor === cursor) throw new IncompleteFollowerScanError();
            if (!state.isRunning || (signal && signal.aborted)) break;

            result.users.forEach(u => followerSet.set(String(u.pk || u.id), u.username || ''));
            cursor = result.nextCursor;
            await persistCheckpoint(state, {
                phase:          'followers',
                ...followersToCheckpoint(followerSet, state),
                followerCursor: cursor,
                followersComplete: !cursor
            });

            if (cursor && state.isRunning) {
                await randomDelay(Constants.TIMING.MIN_DELAY, Constants.TIMING.MAX_DELAY);
            }
        } while (cursor);

        console.log(`[IGRadar] Follower set ready: ${followerSet.size} followers`);
        return followerSet;
    }

    // ─── PHASE 2 HELPERS ─────────────────────────────────────────────────────

    /**
     * Fetches one page of the following list and pushes non-followers that pass
     * the filter check into state.unfollowQueue.
     *
     * @param {string}      userId
     * @param {string|null} cursor
     * @param {Map<string, string>} followerSet
     * @param {Object}      state
     * @param {Function}    sendStatus
     * @param {number}      totalScanned - cumulative users checked so far (for display)
     * @returns {Promise<{nextCursor: string|null, fetched: number}|null>}
     */
    async function scanPage(userId, cursor, followerSet, state, sendStatus, totalScanned) {
        assertActiveAccount(state);
        const signal = state.abortController && state.abortController.signal;
        const result = await IGRadarAPI.fetchFollowingPage(userId, cursor, signal);
        if (!result) return null;
        if (!state.isRunning || (signal && signal.aborted)) return null;
        if (cursor && result.nextCursor === cursor) throw new InvalidResponseError('repeated_cursor');

        const { users, nextCursor } = result;
        for (const user of users) {
            if (!state.isRunning || (signal && signal.aborted)) return null;
            if (state.processedUsers.has(user.username)) continue;
            state.processedUsers.add(user.username);

            const pk = String(user.pk || user.id || '');
            if (followerSet.has(pk)) continue;

            if (state.scanOnly) {
                state.unfollowQueue.push({ username: user.username, fullName: user.full_name || '' });
                continue;
            }

            const displayText       = `${user.username} ${user.full_name || ''}`;
            const { skip, reason }  = IGRadarFilters.shouldSkipUser(
                user.username, displayText, state.whitelist, state.keywords
            );

            if (skip) {
                await publishProcessedUser(user.username, `skipped:${reason}`);
                continue;
            }

            state.unfollowQueue.push({ id: user.id, username: user.username });
        }

        sendStatus(Constants.STATUS.SCANNING, {
            queueSize:    state.unfollowQueue.length,
            totalScanned: totalScanned + users.length
        });
        return { nextCursor, fetched: users.length };
    }

    // ─── MAIN LOOP ────────────────────────────────────────────────────────────

    /**
     * Entry point for the automation session.
     * Loads persisted state, runs Phase 1 (follower set), then Phase 2 (unfollow sweep).
     *
     * @param {Object}   state
     * @param {Function} sendStatus
     */
    async function mainLoop(state, sendStatus) {
        await IGRadarStorage.loadState(state);
        if (state.confirmedUnfollow) state.dryRunMode = false;
        if (state.dryRunMode && !state.scanOnly) {
            state.isRunning = false;
            sendStatus(Constants.STATUS.STOPPED);
            return;
        }
        state.dailyLimit = state.isPremium
            ? Constants.LIMITS.PREMIUM_DAILY_LIMIT
            : Constants.LIMITS.FREE_DAILY_LIMIT;
        sendStatus(Constants.STATUS.STARTED);

        const userId = IGRadarAPI.getCurrentUserId();
        if (!userId) {
            console.error('[IGRadar] Not logged in — ds_user_id cookie missing');
            sendStatus(Constants.STATUS.ERROR, { message: 'Not logged in' });
            state.isRunning = false;
            return;
        }
        if (!state.runUserId) state.runUserId = userId;
        if (String(userId) !== String(state.runUserId)) {
            state.isRunning = false;
            sendStatus(Constants.STATUS.ERROR, { message: 'account_changed' });
            return;
        }

        const storedCheckpoint = await IGRadarStorage.getRunCheckpoint(state.scanOnly, userId);
        if (isUsableCheckpoint(storedCheckpoint, state, userId)) {
            state.runCheckpoint = storedCheckpoint;
        } else {
            state.runCheckpoint = null;
            if (storedCheckpoint) await IGRadarStorage.clearRunCheckpoint(state.scanOnly, userId);
        }

        // ── Phase 1: build follower set ────────────────────────────────────────
        let followerSet;
        const checkpoint = state.runCheckpoint;
        try {
            if (checkpoint && checkpoint.phase === 'following') {
                followerSet = followersFromCheckpoint(checkpoint);
            } else {
                followerSet = await buildFollowerSet(userId, state, sendStatus, checkpoint);
                await persistCheckpoint(state, {
                    phase:              'following',
                    ...followersToCheckpoint(followerSet, state),
                    followerCursor:     null,
                    followingCursor:    null,
                    hasMore:            true,
                    unfollowQueue:       [],
                    processedUsernames: [],
                    totalScanned:       0
                });
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
            if (err instanceof RateLimitError) {
                await handleRateLimit(err, 'followers', state, sendStatus);
                return;
            }
            if (err instanceof IncompleteFollowerScanError) {
                state.isRunning = false;
                await clearCheckpoint(state);
                sendStatus(Constants.STATUS.ERROR, { message: err.code });
                return;
            }
            if (err instanceof AccountChangedError) {
                state.isRunning = false;
                sendStatus(Constants.STATUS.ERROR, { message: err.code });
                return;
            }
            if (stopForAPIError(err, state, sendStatus)) return;
            throw err;
        }

        if (!state.isRunning) return;

        // Brief pause between Phase 1 and Phase 2 to avoid back-to-back bursts
        await randomDelay(Constants.TIMING.MIN_DELAY, Constants.TIMING.MAX_DELAY);
        if (!state.isRunning) return;

        // ── Phase 2: scan following list + process queue ───────────────────────
        const followingCheckpoint = state.runCheckpoint && state.runCheckpoint.phase === 'following'
            ? state.runCheckpoint
            : null;
        let cursor            = followingCheckpoint ? followingCheckpoint.followingCursor || null : null;
        let hasMore           = followingCheckpoint ? followingCheckpoint.hasMore !== false : true;
        let consecutiveErrors = 0;
        let totalScanned      = followingCheckpoint ? followingCheckpoint.totalScanned || 0 : 0;
        if (followingCheckpoint) {
            state.unfollowQueue = [...(followingCheckpoint.unfollowQueue || [])];
            state.processedUsers = new Set(followingCheckpoint.processedUsernames || []);
        }

        while (state.isRunning) {

            // Session limit guard
            if (!state.scanOnly && state.sessionCount >= state.dailyLimit) {
                state.isRunning = false;
                await clearCheckpoint(state);
                sendStatus(Constants.STATUS.LIMIT_REACHED);
                break;
            }

            // Fetch next page when queue is drained and pages remain
            if ((state.scanOnly || state.unfollowQueue.length === 0) && hasMore) {
                try {
                    const scanResult = await scanPage(userId, cursor, followerSet, state, sendStatus, totalScanned);
                    if (!state.isRunning) return;
                    if (scanResult) {
                        consecutiveErrors  = 0;
                        totalScanned      += scanResult.fetched;
                        cursor             = scanResult.nextCursor;
                        hasMore            = !!scanResult.nextCursor;
                        await persistCheckpoint(state, {
                            phase:              'following',
                            followingCursor:    cursor,
                            hasMore,
                            unfollowQueue:       state.unfollowQueue,
                            processedUsernames: Array.from(state.processedUsers),
                            totalScanned
                        });
                    } else {
                        consecutiveErrors++;
                        console.warn(`[IGRadar] scanPage returned null (error ${consecutiveErrors}/3)`);
                        if (consecutiveErrors >= 3) {
                            console.error('[IGRadar] 3 consecutive scan failures — stopping');
                            sendStatus(Constants.STATUS.ERROR, { message: 'api_error' });
                            state.isRunning = false;
                            return;
                        }
                        await randomDelay(Constants.TIMING.MIN_DELAY, Constants.TIMING.MAX_DELAY);
                        continue;
                    }
                } catch (err) {
                    if (err.name === 'AbortError') return;
                    if (err instanceof AccountChangedError) {
                        state.isRunning = false;
                        sendStatus(Constants.STATUS.ERROR, { message: err.code });
                        return;
                    }
                    if (err instanceof RateLimitError) {
                        await handleRateLimit(err, 'following', state, sendStatus);
                        return;
                    }
                    if (stopForAPIError(err, state, sendStatus)) return;
                    throw err;
                }
                if (!state.scanOnly || hasMore) {
                    await randomDelay(Constants.TIMING.MIN_DELAY, Constants.TIMING.MAX_DELAY);
                }
            }

            if (state.scanOnly) {
                if (hasMore) continue;
                if (!state.isRunning) return;
                assertActiveAccount(state);
                try {
                    await IGRadarStorage.saveScanSnapshot(state.unfollowQueue, userId);
                } catch (err) {
                    // The scan is complete, so its checkpoint can make room for the result.
                    console.warn('[IGRadar] Retrying the scan result without its checkpoint:', err);
                    await clearCheckpoint(state);
                    await IGRadarStorage.saveScanSnapshot(state.unfollowQueue, userId);
                }
                await clearCheckpoint(state);
                await compareFollowers(followerSet, userId);
                if (!state.isRunning) return;
                state.isRunning = false;
                sendStatus(Constants.STATUS.COMPLETED, { scanOnly: true });
                return;
            }

            // Drain queue
            while (state.unfollowQueue.length > 0 && state.isRunning) {
                if (state.sessionCount >= state.dailyLimit) break;
                const user   = state.unfollowQueue.shift();
                const signal = state.abortController && state.abortController.signal;
                try {
                    await processUnfollow(user, state, sendStatus, signal);
                } catch (err) {
                    if (err.name === 'AbortError') return;
                    if (err instanceof AccountChangedError) {
                        state.isRunning = false;
                        sendStatus(Constants.STATUS.ERROR, { message: err.code });
                        return;
                    }
                    if (err instanceof RateLimitError) {
                        state.unfollowQueue.unshift(user);
                        await persistCheckpoint(state, {
                            unfollowQueue: state.unfollowQueue
                        });
                        await handleRateLimit(err, 'unfollow', state, sendStatus);
                        return;
                    }
                    if (err && err.code) {
                        state.unfollowQueue.unshift(user);
                        await persistCheckpoint(state, {
                            unfollowQueue: state.unfollowQueue
                        });
                        stopForAPIError(err, state, sendStatus);
                        return;
                    }
                    console.error('[IGRadar] Unfollow error:', err);
                }

                if (!state.isRunning) return;

                await persistCheckpoint(state, {
                    unfollowQueue:       state.unfollowQueue,
                    processedUsernames: Array.from(state.processedUsers),
                    totalScanned,
                    followingCursor:    cursor,
                    hasMore
                });

                await randomDelay(Constants.TIMING.MIN_DELAY, Constants.TIMING.MAX_DELAY);

                if (Math.random() < Constants.UI.HUMAN_PAUSE_PROBABILITY) {
                    await randomDelay(
                        Constants.TIMING.HUMAN_PAUSE_MIN,
                        Constants.TIMING.HUMAN_PAUSE_MAX
                    );
                }
            }

            // All done
            if (!hasMore && state.unfollowQueue.length === 0) {
                state.isRunning = false;
                await clearCheckpoint(state);
                sendStatus(Constants.STATUS.COMPLETED);
                break;
            }
        }
    }

    return { mainLoop };
})();
