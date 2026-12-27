/**
 * @fileoverview Unfollow Radar - Popup Event Handlers
 * @description All user-initiated event handlers and the setup() function
 *   that wires them to DOM elements. Communicates with the content script
 *   via chrome.tabs.sendMessage and delegates UI updates to IGRadarUI.
 * @version 2.0.0
 */

const IGRadarEvents = (function() {
    'use strict';

    let _currentTab = null;
    let whitelistWrites = Promise.resolve();

    /** @param {chrome.tabs.Tab} tab */
    function setCurrentTab(tab) { _currentTab = tab; }

    /**
     * Tab ID for instagram.com (active window first, else any matching tab).
     * @returns {Promise<number|null>}
     */
    async function getInstagramTabId() {
        const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (active && active.url && active.url.includes('instagram.com')) return active.id;
        const tabs = await chrome.tabs.query({ url: ['https://www.instagram.com/*'] });
        return tabs[0] ? tabs[0].id : null;
    }

    function normalizeWatchUsername(u) {
        return String(u || '').trim().replace(/^@/, '').toLowerCase();
    }

    /** @param {string} code */
    function watchErrorKey(code) {
        const map = {
            empty:           'watch.error.empty',
            max_entries:     'watch.error.max_entries',
            duplicate:       'watch.error.duplicate',
            not_found:       'watch.error.not_found',
            profile_failed:  'watch.error.profile_failed',
            snapshot_failed: 'watch.error.snapshot_failed',
            snapshot_incomplete: 'watch.error.snapshot_incomplete',
            not_in_list:     'watch.error.not_in_list',
            rate_limit:      'watch.error.rate_limit',
            auth_required:   'watch.error.auth_required',
            challenge_required: 'watch.error.challenge_required',
            network_error:   'watch.error.network',
            server_error:    'watch.error.server_error',
            invalid_response: 'watch.error.invalid_response',
            api_error:       'watch.error.unknown',
            unknown:         'watch.error.unknown',
            unknown_action:  'watch.error.unknownAction',
            network:         'watch.error.network'
        };
        return map[code] || 'watch.error.unknown';
    }

    /**
     * Safely sends a message to the Instagram content script on the active tab.
     * @param {Object} message
     * @returns {Promise<Object>}
     */
    function sendToContent(message) {
        return chrome.tabs.sendMessage(_currentTab.id, message);
    }

    // ─── MAIN CONTROLS ────────────────────────────────────────────────────────

    async function handleStart(scanOnly = false) {
        if (!_currentTab) return;
        if (!scanOnly) {
            try {
                await whitelistWrites;
            } catch (_) {
                IGRadarUI.updateStatus('error', I18n.t('scan.whitelistSaveFailed'));
                return;
            }
        }
        IGRadarUI.setRunning(true, scanOnly);
        try {
            if (scanOnly && !IGRadarAccountStorage.getScope()) {
                const status = await sendToContent({ action: Constants.ACTIONS.GET_STATUS });
                if (!status?.success || !status.userId) {
                    IGRadarUI.setRunning(false);
                    const key = status?.success ? 'status.authRequired' : 'scan.connectionUnavailable';
                    IGRadarUI.updateStatus('error', `⚠️ ${I18n.t(key)}`);
                    return;
                }
                IGRadarAccountStorage.setScope(status.userId);
                await IGRadarUI.loadScanResults();
            }
            const result = await sendToContent({
                action: Constants.ACTIONS.START, scanOnly, confirmedUnfollow: !scanOnly
            });
            if (!result || !result.success) {
                IGRadarUI.setRunning(false);
                if (result?.error === 'rate_limit') {
                    IGRadarUI.handleRateLimitMessage(result.rateLimit);
                    return;
                }
                const key = {
                    run_already_active: 'messages.runAlreadyActive',
                    not_logged_in: 'status.authRequired'
                }[result?.error] || 'messages.startFailed';
                IGRadarUI.updateStatus('error', `❌ ${I18n.t(key)}`);
                return;
            }
            if (!scanOnly) {
                await IGRadarUI.loadProcessedUsers();
            }
        } catch (err) {
            IGRadarUI.setRunning(false);
            console.error('[IGRadar] Failed to start:', err);
            if (confirm(I18n.t('messages.confirmReload'))) {
                await chrome.tabs.reload(_currentTab.id);
                IGRadarUI.updateStatus('ready', `🔄 ${I18n.t('messages.pageReloaded')}`);
            } else {
                IGRadarUI.updateStatus('error', `❌ ${I18n.t('messages.startFailed')}`);
            }
        }
    }

    async function handleScanAction() {
        if (_currentTab?.url?.startsWith('https://www.instagram.com/')) {
            await handleStart(true);
            return;
        }
        try {
            await chrome.tabs.create({ url: 'https://www.instagram.com/' });
        } catch (err) {
            console.error('[IGRadar] Could not open Instagram:', err);
            IGRadarUI.updateStatus('error', I18n.t('scan.openInstagramHint'));
        }
    }

    async function handleStop() {
        if (!_currentTab) return;
        try {
            await sendToContent({ action: Constants.ACTIONS.STOP });
            IGRadarUI.setRunning(false);
            IGRadarUI.updateStatus('stopped', `⏸ ${I18n.t('status.stopped')}`);
        } catch (err) {
            console.error('[IGRadar] Failed to stop:', err);
        }
    }

    /**
     * Either answer ends the review prompt on this device. The answer is saved
     * before the store opens because the new tab closes the popup.
     */
    async function handleReviewAnswer(openStore) {
        IGRadarUI.hideReviewPrompt();
        try {
            await IGRadarAccountStorage.set({
                [Constants.STORAGE_KEYS.REVIEW_PROMPT_ANSWERED]: true
            });
        } catch (err) {
            console.error('[IGRadar] Could not save the review answer:', err);
        }
        if (openStore) await chrome.tabs.create({ url: Constants.UI.STORE_REVIEWS_URL });
    }

    async function handleReset() {
        if (!confirm(I18n.t('messages.confirmReset'))) return;
        await IGRadarAccountStorage.set({
            [Constants.STORAGE_KEYS.TOTAL_UNFOLLOWED]: 0,
            [Constants.STORAGE_KEYS.LAST_RUN]:         null,
            [Constants.STORAGE_KEYS.UNFOLLOW_STATS]:   { daily: {} },
            [Constants.STORAGE_KEYS.UNFOLLOW_HISTORY]: [],
            [Constants.STORAGE_KEYS.RUN_ACTIVITY]:     []
        });
        await IGRadarAccountStorage.remove([
            Constants.STORAGE_KEYS.FOLLOWER_BASELINE,
            Constants.STORAGE_KEYS.LOST_FOLLOWERS
        ]);
        IGRadarUI.el.totalCount.textContent          = '0';
        IGRadarUI.el.lastRun.textContent             = '-';
        IGRadarUI.clearUserList();
        await IGRadarUI.loadStats();
        await IGRadarUI.loadScanResults();
        IGRadarUI.el.historyStatus.textContent = I18n.t('status.reset');
    }

    async function handleUndo() {
        if (!_currentTab) return;
        try {
            const res = await sendToContent({ action: Constants.ACTIONS.UNDO_LAST });
            if (res.success) {
                IGRadarUI.el.historyStatus.textContent = `${I18n.t('messages.undone')} @${res.username}`;
                await IGRadarUI.loadUndoQueue();
            } else {
                alert(res.message || I18n.t('messages.noUndoAction'));
            }
        } catch (err) {
            console.error('[IGRadar] Failed to undo:', err);
        }
    }

    // ─── KEYWORD HANDLERS ─────────────────────────────────────────────────────

    async function handleAddKeyword() {
        const keyword = IGRadarUI.el.keywordInput.value.trim().toLowerCase();
        if (!keyword) return;
        const data     = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.KEYWORDS]);
        const keywords = data[Constants.STORAGE_KEYS.KEYWORDS] || [];
        if (!keywords.includes(keyword)) {
            keywords.push(keyword);
            await IGRadarAccountStorage.set({ [Constants.STORAGE_KEYS.KEYWORDS]: keywords });
            try { await sendToContent({ action: Constants.ACTIONS.UPDATE_KEYWORDS, keywords }); } catch (_) {}
            IGRadarUI.renderKeywordList(keywords);
        await IGRadarUI.loadScanResults();
        }
        IGRadarUI.el.keywordInput.value = '';
    }

    async function handleRemoveKeyword(keyword) {
        const data     = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.KEYWORDS]);
        const filtered = (data[Constants.STORAGE_KEYS.KEYWORDS] || []).filter(k => k !== keyword);
        await IGRadarAccountStorage.set({ [Constants.STORAGE_KEYS.KEYWORDS]: filtered });
        try { await sendToContent({ action: Constants.ACTIONS.UPDATE_KEYWORDS, keywords: filtered }); } catch (_) {}
        IGRadarUI.renderKeywordList(filtered);
        await IGRadarUI.loadScanResults();
    }

    // ─── WHITELIST HANDLERS ───────────────────────────────────────────────────

    function updateWhitelist(username, add) {
        const key = Constants.STORAGE_KEYS.WHITELIST;
        const account = IGRadarAccountStorage.getScope();
        whitelistWrites = whitelistWrites.catch(() => {}).then(async () => {
            const data = await IGRadarAccountStorage.get(key, account);
            const previous = data[key] || {};
            if (add && Object.hasOwn(previous, username)) return previous;
            const whitelist = add
                ? { ...previous, [username]: { addedDate: Date.now() } }
                : { ...previous };
            if (!add) delete whitelist[username];
            await IGRadarAccountStorage.set({ [key]: whitelist }, account);
            return whitelist;
        });
        return whitelistWrites;
    }

    async function refreshWhitelist(whitelist, focusUsername) {
        IGRadarUI.renderWhitelistList(whitelist);
        await IGRadarUI.loadScanResults({ focusUsername });
    }

    async function handleAddWhitelist() {
        const input = IGRadarUI.el.whitelistInput;
        if (await handleAddToWhitelistFromList(input.value)) input.value = '';
    }

    async function handleRemoveWhitelist(username, button) {
        if (!IGRadarUI.canRemoveWhitelist() || button.dataset.saving === 'true') return;
        const focusedScanButton = document.activeElement === button &&
            button.classList.contains('scan-whitelist');
        button.dataset.saving = 'true';
        IGRadarUI.updateWhitelistRemoveButton(button);
        try {
            const whitelist = await updateWhitelist(username.toLowerCase(), false);
            const restoreFocus = focusedScanButton &&
                (document.activeElement === button || document.activeElement === document.body);
            await refreshWhitelist(whitelist, restoreFocus ? username : undefined);
        } catch (err) {
            console.error('[IGRadar] Could not remove whitelist entry:', err);
            IGRadarUI.updateStatus('error', I18n.t('scan.whitelistSaveFailed'));
        } finally {
            delete button.dataset.saving;
            IGRadarUI.updateWhitelistRemoveButton(button);
        }
    }

    // ─── LICENSE / PREMIUM ────────────────────────────────────────────────────

    /**
     * Validates the entered license key against the Gumroad API.
     * On success, persists premium status and notifies the content script.
     */
    async function handleLicenseActivate() {
        const key = IGRadarUI.el.licenseInput.value.trim();
        if (!key) return;

        IGRadarUI.setLicenseLoading(true);
        IGRadarUI.el.licenseStatus.style.display = 'none';

        try {
            const result = await IGRadarGumroadLicense.activate(key);

            if (result.valid) {
                const email = result.email || null;
                try {
                    await sendToContent({
                        action:       Constants.ACTIONS.UPDATE_LICENSE,
                        isPremium:    true,
                        licenseKey:   key,
                        licenseEmail: email
                    });
                } catch (_) {}
                IGRadarUI.renderPremiumStatus(true, email);
                IGRadarUI.showLicenseResult(true, 'premium.successMessage');
                await IGRadarUI.loadStats();
            } else {
                IGRadarUI.showLicenseResult(false, 'premium.errorInvalid');
            }
        } catch (err) {
            console.error('[IGRadar] License verification failed:', err);
            IGRadarUI.showLicenseResult(false, 'premium.errorNetwork');
        } finally {
            IGRadarUI.setLicenseLoading(false);
        }
    }

    /**
     * Removes the stored license and reverts the user to free tier.
     */
    async function handleDeactivateLicense() {
        if (!confirm(I18n.t('premium.confirmDeactivate'))) return;
        await IGRadarGumroadLicense.deactivate();
        try {
            await IGRadarWatchlistLimits.enforceStorageLimit();
        } catch (err) {
            console.error('[IGRadar] enforceStorageLimit on deactivate', err);
        }
        try {
            await sendToContent({
                action:    Constants.ACTIONS.UPDATE_LICENSE,
                isPremium: false,
                licenseKey:   null,
                licenseEmail: null
            });
        } catch (_) {}
        IGRadarUI.renderPremiumStatus(false, null);
        await IGRadarUI.loadStats();
        const watchTab = document.getElementById('watch-tab');
        if (watchTab && watchTab.classList.contains('active')) {
            await IGRadarUI.loadWatchList();
        }
    }

    // ─── THEME & LANGUAGE ─────────────────────────────────────────────────────

    async function handleThemeToggle() {
        const isDark = document.documentElement.classList.contains('dark-mode');
        const theme  = isDark ? Constants.THEMES.LIGHT : Constants.THEMES.DARK;
        await IGRadarAccountStorage.set({ [Constants.STORAGE_KEYS.THEME]: theme });
        IGRadarUI.applyTheme(theme);
    }

    async function handleLanguageChange(e) {
        const locale = e.target.value;
        await I18n.setLocale(locale);
        IGRadarUI.renderRateLimitAlert();
        await IGRadarUI.loadScanResults();
        const watchTab = document.getElementById('watch-tab');
        if (watchTab && watchTab.classList.contains('active')) await IGRadarUI.loadWatchList();
        const statsTab = document.getElementById('stats-tab');
        if (statsTab && statsTab.classList.contains('active')) await IGRadarUI.renderChart();
    }

    // ─── WATCH LIST ───────────────────────────────────────────────────────────

    async function handleWatchAdd() {
        const user = normalizeWatchUsername(IGRadarUI.el.watchUsernameInput.value);
        if (!user) {
            IGRadarUI.showWatchMessage('watch.error.empty', true);
            return;
        }

        const pre = await IGRadarAccountStorage.get([
            Constants.STORAGE_KEYS.WATCH_LIST,
            Constants.STORAGE_KEYS.IS_PREMIUM
        ]);
        const isPremiumPre = pre[Constants.STORAGE_KEYS.IS_PREMIUM] || false;
        const listPre      = pre[Constants.STORAGE_KEYS.WATCH_LIST] || [];
        const maxSlots     = IGRadarWatchlistLimits.maxEntries(isPremiumPre);
        if (listPre.length >= maxSlots) {
            IGRadarUI.showWatchMessage('watch.error.max_entries', true, {
                freeMax:    Constants.WATCH_LIST.MAX_ENTRIES_FREE,
                premiumMax: Constants.WATCH_LIST.MAX_ENTRIES_PREMIUM
            });
            return;
        }
        if (listPre.some(x => String(x.username || '').toLowerCase() === user)) {
            IGRadarUI.showWatchMessage('watch.error.duplicate', true);
            return;
        }

        IGRadarUI.setWatchListLoading(true);
        IGRadarUI.hideWatchMessage();
        try {
            const tabId = await getInstagramTabId();
            if (tabId == null) {
                IGRadarUI.showWatchMessage('watch.errorNoInstagramTab', true);
                return;
            }
            const res = await chrome.tabs.sendMessage(tabId, {
                action:   Constants.ACTIONS.WATCH_LIST_ADD,
                username: user
            });
            if (res && res.success && res.list) {
                IGRadarUI.el.watchUsernameInput.value = '';
                IGRadarUI.renderWatchList(res.list);
                IGRadarUI.showWatchMessage('watch.addedOk', false);
            } else if (res && res.error === 'max_entries') {
                IGRadarUI.showWatchMessage('watch.error.max_entries', true, {
                    freeMax:    Constants.WATCH_LIST.MAX_ENTRIES_FREE,
                    premiumMax: Constants.WATCH_LIST.MAX_ENTRIES_PREMIUM
                });
            } else if (res && res.error) {
                IGRadarUI.showWatchMessage(watchErrorKey(res.error), true);
            } else if (res && res.message === 'Unknown action') {
                IGRadarUI.showWatchMessage('watch.error.unknownAction', true);
            } else {
                IGRadarUI.showWatchMessage('watch.error.unknown', true);
            }
        } catch (err) {
            console.error('[IGRadar] watch add:', err);
            IGRadarUI.showWatchMessage('watch.errorContentScript', true);
        } finally {
            IGRadarUI.setWatchListLoading(false);
        }
    }

    async function handleWatchRemove(username) {
        IGRadarUI.setWatchListLoading(true);
        IGRadarUI.hideWatchMessage();
        try {
            const tabId = await getInstagramTabId();
            if (tabId == null) {
                IGRadarUI.showWatchMessage('watch.errorNoInstagramTab', true);
                return;
            }
            const res = await chrome.tabs.sendMessage(tabId, {
                action: Constants.ACTIONS.WATCH_LIST_REMOVE,
                username
            });
            if (res && res.success && res.list) {
                IGRadarUI.renderWatchList(res.list);
            } else if (res && res.error) {
                IGRadarUI.showWatchMessage(watchErrorKey(res.error), true);
            }
        } catch (err) {
            console.error('[IGRadar] watch remove:', err);
            IGRadarUI.showWatchMessage('watch.errorContentScript', true);
        } finally {
            IGRadarUI.setWatchListLoading(false);
        }
    }

    async function handleWatchRefreshOne(username) {
        IGRadarUI.setWatchListLoading(true);
        IGRadarUI.hideWatchMessage();
        try {
            const tabId = await getInstagramTabId();
            if (tabId == null) {
                IGRadarUI.showWatchMessage('watch.errorNoInstagramTab', true);
                return;
            }
            const res = await chrome.tabs.sendMessage(tabId, {
                action:   Constants.ACTIONS.WATCH_LIST_REFRESH,
                username
            });
            if (res && res.success && res.list) {
                IGRadarUI.renderWatchList(res.list);
                IGRadarUI.showWatchMessage('watch.refreshedOk', false);
            } else if (res && res.error) {
                IGRadarUI.showWatchMessage(watchErrorKey(res.error), true);
            } else if (res && res.message === 'Unknown action') {
                IGRadarUI.showWatchMessage('watch.error.unknownAction', true);
            } else {
                IGRadarUI.showWatchMessage('watch.error.unknown', true);
            }
        } catch (err) {
            console.error('[IGRadar] watch refresh one:', err);
            IGRadarUI.showWatchMessage('watch.errorContentScript', true);
        } finally {
            IGRadarUI.setWatchListLoading(false);
        }
    }

    async function handleWatchRefreshAll() {
        IGRadarUI.setWatchListLoading(true);
        IGRadarUI.hideWatchMessage();
        try {
            const tabId = await getInstagramTabId();
            if (tabId == null) {
                IGRadarUI.showWatchMessage('watch.errorNoInstagramTab', true);
                return;
            }
            const res = await chrome.tabs.sendMessage(tabId, {
                action: Constants.ACTIONS.WATCH_LIST_REFRESH
            });
            if (res && res.success && res.list) {
                IGRadarUI.renderWatchList(res.list);
                IGRadarUI.showWatchMessage('watch.refreshedAllOk', false);
            } else if (res && res.error) {
                IGRadarUI.showWatchMessage(watchErrorKey(res.error), true);
            } else if (res && res.message === 'Unknown action') {
                IGRadarUI.showWatchMessage('watch.error.unknownAction', true);
            } else {
                IGRadarUI.showWatchMessage('watch.error.unknown', true);
            }
        } catch (err) {
            console.error('[IGRadar] watch refresh all:', err);
            IGRadarUI.showWatchMessage('watch.errorContentScript', true);
        } finally {
            IGRadarUI.setWatchListLoading(false);
        }
    }

    /**
     * @param {MouseEvent} e
     */
    function handleWatchListClick(e) {
        const refreshBtn = e.target.closest('[data-watch-refresh]');
        if (refreshBtn) {
            handleWatchRefreshOne(refreshBtn.getAttribute('data-watch-refresh'));
            return;
        }
        const removeBtn = e.target.closest('[data-watch-remove]');
        if (removeBtn) {
            handleWatchRemove(removeBtn.getAttribute('data-watch-remove'));
            return;
        }
        const header = e.target.closest('.watch-list__header');
        if (header && !e.target.closest('.watch-list__actions')) {
            const item   = header.closest('.watch-list__item');
            const detail = item && item.querySelector('.watch-list__detail');
            if (!detail) return;
            const expanded = header.getAttribute('aria-expanded') === 'true';
            header.setAttribute('aria-expanded', expanded ? 'false' : 'true');
            detail.hidden = expanded;
        }
    }

    /**
     * @param {KeyboardEvent} e
     */
    function handleWatchListKeydown(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const header = e.target.closest('.watch-list__header');
        if (!header) return;
        e.preventDefault();
        header.click();
    }

    // ─── PER-USER LIST ACTIONS ────────────────────────────────────────────────

    /**
     * Re-follows a user via the content script and updates the list row UI.
     * @param {string}      username
     * @param {HTMLElement} liElement - the list row to update on success
     */
    async function handleUndoSingleUser(username, liElement) {
        if (!_currentTab) return;
        try {
            const res = await sendToContent({ action: Constants.ACTIONS.UNDO_SINGLE, username });
            if (res.success) {
                IGRadarUI.updateStatus('ready', `↶ ${I18n.t('messages.undone')}: @${username}`);
                liElement.classList.replace('unfollowed', 'undone');
                liElement.querySelector('.user-icon').textContent = '↶';
                const undoBtn = liElement.querySelector('.undo-btn');
                if (undoBtn) undoBtn.remove();
                await IGRadarUI.loadUndoQueue();
            } else {
                alert(res.message || I18n.t('messages.undoFailed'));
            }
        } catch (_) {
            alert(I18n.t('messages.undoFailedDetail'));
        }
    }

    /**
     * Adds a username to the account's whitelist and refreshes its local results.
     * @param {string}      username
     * @param {HTMLElement} btnElement - the whitelist button to mark as added
     */
    async function handleAddToWhitelistFromList(username, btnElement) {
        const cleanName = username.trim().replace(/^@/, '').toLowerCase();
        if (!cleanName) return false;
        if (btnElement) btnElement.disabled = true;
        try {
            await refreshWhitelist(await updateWhitelist(cleanName, true));
            if (btnElement?.isConnected) {
                btnElement.textContent = '✓';
                btnElement.classList.add('added');
            }
            return true;
        } catch (err) {
            if (btnElement) btnElement.disabled = false;
            console.error('[IGRadar] Could not add whitelist entry:', err);
            IGRadarUI.updateStatus('error', I18n.t('scan.whitelistSaveFailed'));
            return false;
        }
    }

    // ─── WIRE LISTENERS ───────────────────────────────────────────────────────

    /** Attaches all event listeners to the cached DOM elements. */
    function setup() {
        IGRadarUI.el.tabBtns.forEach(btn =>
            btn.addEventListener('click', () => IGRadarUI.switchTab(btn.dataset.tab))
        );
        document.querySelector('.tabs').addEventListener('keydown', IGRadarUI.handleTabKeyboard);

        IGRadarUI.el.refreshScanBtn.addEventListener('click', handleScanAction);
        IGRadarUI.el.startBtn.addEventListener('click', () => IGRadarUI.setUnfollowConfirmation(true, true));
        IGRadarUI.el.confirmUnfollowBtn.addEventListener('click', () => handleStart());
        IGRadarUI.el.cancelUnfollowBtn.addEventListener('click', () => IGRadarUI.setUnfollowConfirmation(false, true));
        IGRadarUI.el.unfollowOptions.addEventListener('toggle', event => {
            if (!event.currentTarget.open) IGRadarUI.setUnfollowConfirmation(false);
        });
        IGRadarUI.el.openReviewBtn.addEventListener('click', () => handleReviewAnswer(true));
        IGRadarUI.el.dismissReviewBtn.addEventListener('click', () => handleReviewAnswer(false));
        IGRadarUI.el.stopBtn.addEventListener('click',     handleStop);
        IGRadarUI.el.resetBtn.addEventListener('click',    handleReset);
        IGRadarUI.el.undoBtn.addEventListener('click',     handleUndo);

        IGRadarUI.el.addKeywordBtn.addEventListener('click', handleAddKeyword);
        IGRadarUI.el.keywordInput.addEventListener('keypress', e => {
            if (e.key === 'Enter') handleAddKeyword();
        });

        IGRadarUI.el.addWhitelistBtn.addEventListener('click', handleAddWhitelist);
        IGRadarUI.el.whitelistInput.addEventListener('keypress', e => {
            if (e.key === 'Enter') handleAddWhitelist();
        });

        IGRadarUI.el.exportCsvBtn.addEventListener('click', IGRadarUI.handleExportCsv);
        IGRadarUI.el.themeToggle.addEventListener('click',  handleThemeToggle);
        IGRadarUI.el.langSelect.addEventListener('change',  handleLanguageChange);

        IGRadarUI.el.activateLicenseBtn.addEventListener('click', handleLicenseActivate);
        IGRadarUI.el.licenseInput.addEventListener('keypress', e => {
            if (e.key === 'Enter') handleLicenseActivate();
        });
        IGRadarUI.el.deactivateLicenseBtn.addEventListener('click', handleDeactivateLicense);

        if (IGRadarUI.el.limitUpgradeHint) {
            IGRadarUI.el.limitUpgradeHint.addEventListener('click', () => IGRadarUI.switchTab('premium'));
        }
        if (IGRadarUI.el.exportCsvLock) {
            IGRadarUI.el.exportCsvLock.addEventListener('click', () => IGRadarUI.switchTab('premium'));
        }

        if (IGRadarUI.el.watchAddBtn) {
            IGRadarUI.el.watchAddBtn.addEventListener('click', handleWatchAdd);
        }
        if (IGRadarUI.el.watchUsernameInput) {
            IGRadarUI.el.watchUsernameInput.addEventListener('keypress', e => {
                if (e.key === 'Enter') handleWatchAdd();
            });
        }
        if (IGRadarUI.el.watchRefreshAllBtn) {
            IGRadarUI.el.watchRefreshAllBtn.addEventListener('click', handleWatchRefreshAll);
        }
        if (IGRadarUI.el.watchList) {
            IGRadarUI.el.watchList.addEventListener('click', handleWatchListClick);
            IGRadarUI.el.watchList.addEventListener('keydown', handleWatchListKeydown);
        }
    }

    return {
        setCurrentTab,
        handleRemoveKeyword,
        handleRemoveWhitelist,
        handleUndoSingleUser,
        handleAddToWhitelistFromList,
        setup
    };
})();
