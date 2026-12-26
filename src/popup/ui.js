/**
 * @fileoverview Unfollow Radar - Popup UI Module
 * @description Owns every DOM interaction: element caching, tab switching,
 *   status bar updates, list renders, theme, chart, and message-driven
 *   UI state transitions.
 *
 *   IGRadarEvents is referenced lazily (event callbacks fire after all
 *   scripts have loaded) so the forward reference is safe.
 * @version 2.0.0
 */

const IGRadarUI = (function() {
    'use strict';

    // ─── STATE ────────────────────────────────────────────────────────────────

    /** Populated by cacheElements(). Always the same object reference. */
    const el = {};
    let chart             = null;
    let rateLimitInterval = null;
    let rateLimitData = null;
    let sessionLimitReached = false;
    let scanResultsVersion = 0;
    let onInstagramTab    = null;
    let hasSnapshot       = false;
    let hasCandidates     = false;
    let scanPaused        = false;
    let runningScan       = false;
    let lastRunInterrupted = false;
    let reviewAnswered    = false;
    let displayedUsers    = new Set();
    let _isRunning        = false;

    // ─── ELEMENT CACHE ────────────────────────────────────────────────────────

    /**
     * Queries and stores all required DOM elements.
     * Must be called once before any other function that accesses `el`.
     */
    function cacheElements() {
        el.tabBtns            = document.querySelectorAll('.tab-btn');
        el.tabContents        = document.querySelectorAll('.tab-content');
        el.startBtn           = document.getElementById('startBtn');
        el.stopBtn            = document.getElementById('stopBtn');
        el.resetBtn           = document.getElementById('resetBtn');
        el.undoBtn            = document.getElementById('undoBtn');
        el.undoCount          = document.getElementById('undoCount');
        el.sessionCount       = document.getElementById('sessionCount');
        el.totalCount         = document.getElementById('totalCount');
        el.lastRun            = document.getElementById('lastRun');
        el.statusText         = document.getElementById('statusText');
        el.statusIndicator    = document.getElementById('statusIndicator');
        el.userList           = document.getElementById('userList');
        el.rateLimitAlert     = document.getElementById('rateLimitAlert');
        el.rateLimitText      = document.getElementById('rateLimitText');
        el.rateLimitCountdown = document.getElementById('rateLimitCountdown');
        el.refreshScanBtn     = document.getElementById('refreshScanBtn');
        el.refreshScanLabel   = document.getElementById('refreshScanLabel');
        el.stopLabel          = document.getElementById('stopLabel');
        el.scanResults        = document.getElementById('scanResults');
        el.scanEmptyState     = document.getElementById('scanEmptyState');
        el.scanSummary        = document.getElementById('scanSummary');
        el.scanSummaryCount   = document.getElementById('scanSummaryCount');
        el.scanSummaryDate    = document.getElementById('scanSummaryDate');
        el.scanZeroResults    = document.getElementById('scanZeroResults');
        el.scanUsers          = document.getElementById('scanUsers');
        el.lostFollowers      = document.getElementById('lostFollowers');
        el.lostFollowersSummary = document.getElementById('lostFollowersSummary');
        el.lostFollowersList  = document.getElementById('lostFollowersList');
        el.lostFollowersNote  = document.getElementById('lostFollowersNote');
        el.lostFollowersStorage = document.getElementById('lostFollowersStorage');
        el.reviewPrompt       = document.getElementById('reviewPrompt');
        el.openReviewBtn      = document.getElementById('openReviewBtn');
        el.dismissReviewBtn   = document.getElementById('dismissReviewBtn');
        el.unfollowOptions    = document.getElementById('unfollowOptions');
        el.unfollowConfirmation = document.getElementById('unfollowConfirmation');
        el.confirmUnfollowBtn = document.getElementById('confirmUnfollowBtn');
        el.cancelUnfollowBtn  = document.getElementById('cancelUnfollowBtn');
        el.historyStatus      = document.getElementById('historyStatus');
        el.limitReachedAlert  = document.getElementById('limitReachedAlert');
        el.keywordInput       = document.getElementById('keywordInput');
        el.addKeywordBtn      = document.getElementById('addKeywordBtn');
        el.keywordList        = document.getElementById('keywordList');
        el.whitelistInput     = document.getElementById('whitelistInput');
        el.addWhitelistBtn    = document.getElementById('addWhitelistBtn');
        el.whitelistList      = document.getElementById('whitelistList');
        el.chartContainer     = document.getElementById('chart');
        el.exportCsvBtn       = document.getElementById('exportCsvBtn');
        el.themeToggle        = document.getElementById('themeToggle');
        el.langSelect         = document.getElementById('langSelect');
        el.statusBar          = document.getElementById('statusBar');
        el.userListEmpty      = document.getElementById('userListEmpty');
        el.sessionProgress      = document.getElementById('sessionProgress');
        el.premiumBadge         = document.getElementById('premiumBadge');
        el.premiumEmail         = document.getElementById('premiumEmail');
        el.licenseInput         = document.getElementById('licenseInput');
        el.activateLicenseBtn   = document.getElementById('activateLicenseBtn');
        el.licenseStatus        = document.getElementById('licenseStatus');
        el.deactivateWrapper    = document.getElementById('deactivateWrapper');
        el.deactivateLicenseBtn = document.getElementById('deactivateLicenseBtn');
        el.licenseForm          = document.getElementById('licenseForm');
        el.limitUpgradeHint     = document.getElementById('limitUpgradeHint');
        el.buyWrapper           = document.getElementById('buyWrapper');
        el.buyOnGumroadBtn      = document.getElementById('buyOnGumroadBtn');
        el.manageSubscriptionLink = document.getElementById('manageSubscriptionLink');
        el.exportCsvLock        = document.getElementById('exportCsvLock');
        el.watchUsernameInput   = document.getElementById('watchUsernameInput');
        el.watchAddBtn          = document.getElementById('watchAddBtn');
        el.watchRefreshAllBtn   = document.getElementById('watchRefreshAllBtn');
        el.watchList            = document.getElementById('watchList');
        el.watchMessage         = document.getElementById('watchMessage');
        el.watchListEmpty       = document.getElementById('watchListEmpty');
        el.watchSlotLimitHint   = document.getElementById('watchSlotLimitHint');
    }

    // ─── DOM HELPERS ──────────────────────────────────────────────────────────

    /**
     * Creates a DOM element, assigns attributes, and optionally sets text.
     * Supports className, dataset, aria-* prefixed, and regular HTML attributes.
     *
     * @param {string} tag
     * @param {Object} [attrs={}]
     * @param {string} [text='']
     * @returns {HTMLElement}
     */
    function createElement(tag, attrs = {}, text = '') {
        const node = document.createElement(tag);
        for (const [key, val] of Object.entries(attrs)) {
            if (key === 'className') {
                node.className = val;
            } else if (key === 'dataset') {
                for (const [dk, dv] of Object.entries(val)) { node.dataset[dk] = dv; }
            } else if (key.startsWith('aria')) {
                node.setAttribute(key.replace(/([A-Z])/g, '-$1').toLowerCase(), val);
            } else {
                node.setAttribute(key, val);
            }
        }
        if (text) node.textContent = text;
        return node;
    }

    // ─── TABS ─────────────────────────────────────────────────────────────────

    /**
     * Activates the named tab and deactivates all others.
     * @param {string} tabName
     */
    function switchTab(tabName) {
        el.tabBtns.forEach(btn => {
            const active = btn.dataset.tab === tabName;
            btn.tabIndex = active ? 0 : -1;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active);
        });
        el.tabContents.forEach(content => {
            const active = content.id === `${tabName}-tab`;
            content.classList.toggle('active', active);
            if (active) content.removeAttribute('hidden');
            else content.setAttribute('hidden', '');
        });
        if (tabName === 'stats') renderChart();
        if (tabName === 'watch') loadWatchList();

    }

    /**
     * Keyboard handler for the tab bar — arrow keys move focus and activate tabs.
     * @param {KeyboardEvent} e
     */
    function handleTabKeyboard(e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const tabs = Array.from(document.querySelectorAll('.tab-btn'));
        const idx  = tabs.findIndex(t => t === document.activeElement);
        if (idx === -1) return;
        const next = e.key === 'ArrowRight'
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
        tabs[next].focus();
        tabs[next].click();
        e.preventDefault();
    }

    // ─── STATUS BAR ───────────────────────────────────────────────────────────

    /**
     * Updates the status indicator and message text.
     * @param {'active'|'stopped'|'ready'|'error'} type
     * @param {string} message
     */
    function updateStatus(type, message) {
        el.statusBar.hidden = !message;
        el.statusText.textContent = message;
        el.statusIndicator.className = 'status-indicator';
        if (type === 'active')  el.statusIndicator.classList.add('active');
        if (type === 'stopped') el.statusIndicator.classList.add('stopped');
        if (type === 'ready')   el.statusIndicator.classList.add('ready');
        el.statusBar.className = 'status-bar';
        if (type === 'active')  el.statusBar.classList.add('active');
        if (type === 'stopped') el.statusBar.classList.add('stopped');
        if (type === 'ready')   el.statusBar.classList.add('ready');
    }

    /**
     * Updates the undo button visibility and badge count.
     * @param {number} count
     */
    function updateUndoButton(count) {
        el.undoCount.textContent = count;
        el.undoBtn.style.display = count > 0 ? 'inline-block' : 'none';
    }

    /**
     * Toggles the running state and flips start/stop button visibility.
     * @param {boolean} running
     */
    function setRunning(running, scanOnly = runningScan) {
        const removalWasAllowed = canRemoveWhitelist();
        _isRunning = running;
        runningScan = running && scanOnly;
        if (removalWasAllowed !== canRemoveWhitelist()) {
            for (const list of [el.scanUsers, el.whitelistList]) {
                for (const button of list.querySelectorAll('[data-whitelist-remove]')) {
                    updateWhitelistRemoveButton(button);
                }
            }
        }
        el.stopBtn.hidden = !running;
        el.scanEmptyState.hidden = hasSnapshot || running;
        if (running) setUnfollowConfirmation(false);
        updateRunButtons();
    }

    function canRemoveWhitelist() {
        return !_isRunning || runningScan;
    }

    function updateWhitelistRemoveButton(button) {
        button.disabled = !canRemoveWhitelist() || button.dataset.saving === 'true';
        button.title = I18n.t(canRemoveWhitelist() ? 'scan.removeWhitelist' : 'scan.removeWhitelistAfterRun');
    }

    function updateRunButtons() {
        const waiting = rateLimitData?.until > Date.now();
        const canUnfollow = hasCandidates && IGRadarAccountStorage.getScope() &&
            !waiting && !sessionLimitReached && !_isRunning;
        el.startBtn.disabled = !canUnfollow;
        el.confirmUnfollowBtn.disabled = !canUnfollow;
        el.refreshScanBtn.disabled = onInstagramTab === null || waiting || _isRunning;
        el.refreshScanBtn.hidden = _isRunning && !hasSnapshot;
        el.refreshScanBtn.classList.toggle('btn-primary', !hasSnapshot);
        el.refreshScanBtn.classList.toggle('btn-outline', hasSnapshot);
        const refreshKey = onInstagramTab === false ? 'scan.openInstagram'
            : scanPaused ? 'scan.resume'
            : hasSnapshot ? 'scan.refresh' : 'scan.start';
        el.refreshScanLabel.textContent = I18n.t(refreshKey);
        el.stopLabel.textContent = I18n.t(runningScan ? 'scan.stop' : 'buttons.stop');
        updateReviewPrompt();
    }

    /** A saved snapshot only ever comes from a scan that finished completely. */
    function updateReviewPrompt() {
        el.reviewPrompt.hidden = !hasSnapshot || reviewAnswered || _isRunning ||
            scanPaused || lastRunInterrupted;
    }

    function hideReviewPrompt() {
        reviewAnswered = true;
        updateReviewPrompt();
    }

    function setInstagramTab(available) {
        onInstagramTab = available;
        updateRunButtons();
    }

    function setUnfollowConfirmation(visible, focus = false) {
        el.unfollowConfirmation.hidden = !visible;
        el.startBtn.hidden = visible;
        if (focus) (visible ? el.cancelUnfollowBtn : el.startBtn).focus();
    }

    // ─── DATA LOADERS ─────────────────────────────────────────────────────────

    async function loadStats() {
        const data = await IGRadarAccountStorage.get([
            Constants.STORAGE_KEYS.SESSION_COUNT,
            Constants.STORAGE_KEYS.TOTAL_UNFOLLOWED,
            Constants.STORAGE_KEYS.LAST_RUN,
            Constants.STORAGE_KEYS.SESSION_START,
            Constants.STORAGE_KEYS.IS_PREMIUM
        ]);
        const sc        = data[Constants.STORAGE_KEYS.SESSION_COUNT]    || 0;
        const tu        = data[Constants.STORAGE_KEYS.TOTAL_UNFOLLOWED]  || 0;
        const lr        = data[Constants.STORAGE_KEYS.LAST_RUN];
        const isPremium = data[Constants.STORAGE_KEYS.IS_PREMIUM]        || false;
        const limit     = isPremium
            ? Constants.LIMITS.PREMIUM_DAILY_LIMIT
            : Constants.LIMITS.FREE_DAILY_LIMIT;

        el.sessionCount.textContent = `${sc}/${limit}`;
        el.totalCount.textContent   = tu;
        el.lastRun.textContent = lr ? new Date(lr).toLocaleString(I18n.getLocale()) : '—';

        el.sessionProgress.parentElement.setAttribute('aria-valuemax', limit);
        const pct = Math.min((sc / limit) * 100, 100);
        el.sessionProgress.style.width = `${pct}%`;
        el.sessionProgress.parentElement.setAttribute('aria-valuenow', sc);

        sessionLimitReached = false;
        if (sc >= limit) {
            const sessionStart = data[Constants.STORAGE_KEYS.SESSION_START] || Date.now();
            const timeLeft     = Constants.TIMING.SESSION_DURATION - (Date.now() - sessionStart);
            if (timeLeft > 0) {
                el.limitReachedAlert.style.display = 'block';
                if (el.limitUpgradeHint && !isPremium) {
                    el.limitUpgradeHint.style.display = 'block';
                }
                sessionLimitReached = true;
            }
        }
        el.limitReachedAlert.style.display = sessionLimitReached ? 'block' : 'none';
        updateRunButtons();
    }

    async function loadKeywords() {
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.KEYWORDS]);
        renderKeywordList(data[Constants.STORAGE_KEYS.KEYWORDS] || []);
    }

    async function loadWhitelist() {
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.WHITELIST]);
        renderWhitelistList(data[Constants.STORAGE_KEYS.WHITELIST] || {});
    }

    async function loadTheme() {
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.THEME]);
        applyTheme(data[Constants.STORAGE_KEYS.THEME] || Constants.THEMES.LIGHT);
    }

    function formatScanDate(timestamp) {
        return new Date(timestamp).toLocaleString(I18n.getLocale(), {
            dateStyle: 'short',
            timeStyle: 'short'
        });
    }

    /** @returns {HTMLElement[]} the initial badge and profile link of a result row */
    function createProfileCells(username) {
        const link = document.createElement('a');
        link.href = `https://www.instagram.com/${encodeURIComponent(username)}/`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `@${username}`;
        const initial = createElement('span', {
            className: 'scan-user-initial',
            ariaHidden: 'true'
        }, username[0]?.toLocaleUpperCase(I18n.getLocale()) || '');
        return [initial, link];
    }

    /**
     * Shows who left the follower list between the last two completed scans.
     * @param {{since: number|null, until: number, usernames: string[], baselineSaved: boolean}} [result]
     */
    function renderLostFollowers(result) {
        el.lostFollowers.hidden = !hasSnapshot;
        const usernames = result?.usernames || [];
        const compared = !!result?.since;
        const summaryKey = compared ? (usernames.length ? 'lost.found' : 'lost.none')
            : result?.baselineSaved ? 'lost.baseline' : 'lost.pending';
        el.lostFollowersSummary.textContent = I18n.t(summaryKey, compared ? {
            count: usernames.length,
            from: formatScanDate(result.since),
            to: formatScanDate(result.until)
        } : {});
        const rows = document.createDocumentFragment();
        for (const username of usernames) {
            const item = document.createElement('li');
            item.append(...createProfileCells(username));
            rows.append(item);
        }
        el.lostFollowersList.replaceChildren(rows);
        el.lostFollowersNote.hidden = !usernames.length;
        el.lostFollowersStorage.hidden = result?.baselineSaved !== false;
    }

    async function loadScanResults({ focusUsername } = {}) {
        const version = ++scanResultsVersion;
        const {
            SCAN_SNAPSHOT, LOST_FOLLOWERS, WHITELIST, KEYWORDS, REVIEW_PROMPT_ANSWERED
        } = Constants.STORAGE_KEYS;
        const data = await IGRadarAccountStorage.get([
            SCAN_SNAPSHOT, LOST_FOLLOWERS, WHITELIST, KEYWORDS, REVIEW_PROMPT_ANSWERED
        ]);
        if (version !== scanResultsVersion) return;
        const snapshot = data[SCAN_SNAPSHOT];
        if (data[REVIEW_PROMPT_ANSWERED]) reviewAnswered = true;
        const whitelist = data[WHITELIST] || {};
        const candidates = (snapshot?.candidates || []).filter(({ username, fullName }) =>
            !IGRadarFilters.shouldSkipUser(
                username, `${username} ${fullName}`, {}, data[KEYWORDS] || []
            ).skip
        );
        const eligible = candidates.filter(({ username }) => !IGRadarFilters.isWhitelisted(username, whitelist)).length;
        hasSnapshot = !!snapshot;
        hasCandidates = eligible > 0;
        el.scanResults.hidden = !hasSnapshot;
        el.scanSummary.hidden = !hasSnapshot;
        el.scanEmptyState.hidden = hasSnapshot || _isRunning;
        el.scanZeroResults.hidden = candidates.length > 0;
        el.scanZeroResults.textContent = I18n.t(
            snapshot?.candidates.length ? 'scan.filteredEmpty' : 'scan.noMatches'
        );
        el.unfollowOptions.hidden = !hasCandidates;
        if (!hasCandidates) setUnfollowConfirmation(false);
        el.scanSummaryCount.textContent = snapshot ? I18n.t('scan.resultCount', { count: eligible }) : '';
        el.scanSummaryDate.textContent = snapshot ? I18n.t('scan.lastScan', {
            date: formatScanDate(snapshot.completedAt)
        }) : '';
        renderLostFollowers(data[LOST_FOLLOWERS]);
        const listScroll = el.scanUsers.scrollTop;
        const users = document.createDocumentFragment();
        let focusButton;
        for (const { username } of candidates) {
            const item = document.createElement('li');
            const protectedUser = IGRadarFilters.isWhitelisted(username, whitelist);
            const button = createElement('button', {
                className: protectedUser ? 'scan-whitelist is-protected' : 'scan-whitelist',
                type: 'button',
                ariaLabel: I18n.t(protectedUser ? 'scan.removeWhitelistUser' : 'scan.whitelistUser', {
                    username
                })
            }, I18n.t(protectedUser ? 'scan.whitelisted' : 'scan.addWhitelist'));
            if (protectedUser) {
                button.dataset.whitelistRemove = '';
                button.append(createElement('span', { ariaHidden: 'true', className: 'scan-whitelist-remove' }, '×'));
                updateWhitelistRemoveButton(button);
                button.addEventListener('click', () => IGRadarEvents.handleRemoveWhitelist(username, button));
            } else {
                button.addEventListener('click', () => IGRadarEvents.handleAddToWhitelistFromList(username, button));
            }
            item.append(...createProfileCells(username), button);
            users.append(item);
            if (username === focusUsername) focusButton = button;
        }
        el.scanUsers.replaceChildren(users);
        el.scanUsers.scrollTop = listScroll;
        focusButton?.focus({ preventScroll: true });
        updateRunButtons();
    }

    async function loadUndoQueue() {
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.UNDO_QUEUE]);
        updateUndoButton((data[Constants.STORAGE_KEYS.UNDO_QUEUE] || []).length);
    }

    // ─── LIST RENDERS ─────────────────────────────────────────────────────────

    /**
     * Re-renders the keyword filter list.
     * Remove buttons call back into IGRadarEvents at click time (safe lazy ref).
     * @param {string[]} keywords
     */
    function renderKeywordList(keywords) {
        el.keywordList.innerHTML = '';
        for (const keyword of keywords) {
            const li  = createElement('li');
            const btn = createElement('button', { className: 'remove-btn', dataset: { keyword } }, '✕');
            btn.addEventListener('click', () => IGRadarEvents.handleRemoveKeyword(keyword));
            li.appendChild(createElement('span', {}, keyword));
            li.appendChild(btn);
            el.keywordList.appendChild(li);
        }
    }

    /**
     * Re-renders the whitelist.
     * @param {Object} whitelist - { [username]: { addedDate } }
     */
    function renderWhitelistList(whitelist) {
        el.whitelistList.innerHTML = '';
        for (const username of Object.keys(whitelist)) {
            const li  = createElement('li');
            const btn = createElement('button', {
                className: 'remove-btn',
                type: 'button',
                dataset: { whitelistRemove: '' },
                ariaLabel: I18n.t('scan.removeWhitelistUser', { username })
            }, '✕');
            updateWhitelistRemoveButton(btn);
            btn.addEventListener('click', () => IGRadarEvents.handleRemoveWhitelist(username, btn));
            li.appendChild(createElement('span', {}, `@${username}`));
            li.appendChild(btn);
            el.whitelistList.appendChild(li);
        }
    }

    // ─── THEME ────────────────────────────────────────────────────────────────

    /**
     * Applies the given theme to the document root and updates the toggle button.
     * @param {'light'|'dark'} theme
     */
    function applyTheme(theme) {
        const isDark = theme === Constants.THEMES.DARK;
        document.documentElement.classList.toggle('dark-mode', isDark);
        el.themeToggle.textContent = isDark ? '☀️' : '🌙';
        el.themeToggle.setAttribute('aria-pressed', isDark);
    }

    // ─── CHART & CSV ──────────────────────────────────────────────────────────

    /** Renders (or updates) the 30-day unfollow activity chart via Chartist. */
    async function renderChart() {
        const data   = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.UNFOLLOW_STATS]);
        const stats  = data[Constants.STORAGE_KEYS.UNFOLLOW_STATS] || { daily: {} };
        const labels = [];
        const series = [];

        for (let i = Constants.LIMITS.CHART_DAYS - 1; i >= 0; i--) {
            const date    = new Date(Date.now() - i * 86400000);
            const dateStr = date.toISOString().split('T')[0];
            // One label a week, counted back from today; 30 of them overlap in the popup.
            labels.push(i % 7 ? '' : date.toLocaleDateString(
                I18n.getLocale(), { day: 'numeric', month: 'numeric' }
            ));
            series.push(stats.daily[dateStr] ? stats.daily[dateStr].unfollowed : 0);
        }

        if (chart) {
            chart.update({ labels, series: [series] });
        } else {
            chart = new Chartist.Line(
                el.chartContainer,
                { labels, series: [series] },
                { fullWidth: true, chartPadding: { right: 20 }, low: 0, showArea: true }
            );
        }
    }

    /** Downloads the unfollow history as a UTF-8 BOM CSV file. Premium only. */
    async function handleExportCsv() {
        const premiumData = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.IS_PREMIUM]);
        if (!premiumData[Constants.STORAGE_KEYS.IS_PREMIUM]) {
            IGRadarUI.switchTab('premium');
            return;
        }

        const data    = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.UNFOLLOW_HISTORY]);
        const history = data[Constants.STORAGE_KEYS.UNFOLLOW_HISTORY] || [];
        if (history.length === 0) { alert(I18n.t('messages.noHistory')); return; }

        const rows = ['Username,Date,Reason'].concat(
            history.map(r => [r.username, r.date, r.reason].join(','))
        );
        const csv  = '\uFEFF' + rows.join('\n');
        const url  = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        const link = document.createElement('a');
        link.href     = url;
        link.download = `ig-unfollow-radar-history-${Date.now()}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    // ─── USER LIST ────────────────────────────────────────────────────────────

    /**
     * Appends one entry to the processed-user list panel.
     * Deduplicates by username+action key. Trims list to MAX_USER_LIST_DISPLAY.
     * Per-row action buttons delegate to IGRadarEvents (safe lazy ref).
     *
     * @param {string} username
     * @param {string} action
     * @param {number} timestamp
     */
    async function addUserToList(username, action, timestamp) {
        const key = `${username}:${action}`;
        if (displayedUsers.has(key)) return;
        displayedUsers.add(key);

        const data          = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.WHITELIST]);
        const whitelist     = data[Constants.STORAGE_KEYS.WHITELIST] || {};
        const isWhitelisted = IGRadarFilters.isWhitelisted(username, whitelist);
        const time          = new Date(timestamp).toLocaleTimeString(
            I18n.getLocale(), { hour: '2-digit', minute: '2-digit' }
        );

        let icon = '', cls = '';
        if (action === Constants.USER_ACTIONS.UNFOLLOWED)   { icon = '✓';  cls = 'unfollowed'; }
        else if (action === Constants.USER_ACTIONS.DRY_RUN) { icon = '🧪'; cls = 'dry-run'; }
        else if (action.startsWith('skipped:'))             { icon = '⊘';  cls = 'skipped'; }

        const li         = createElement('li', { className: cls, dataset: { username } });
        const actionsDiv = createElement('div', { className: 'user-actions' });

        li.appendChild(createElement('span', { className: 'user-icon' }, icon));
        li.appendChild(createElement('span', { className: 'user-name' }, `@${username}`));
        li.appendChild(createElement('span', { className: 'user-time' }, time));

        if (action === Constants.USER_ACTIONS.UNFOLLOWED) {
            const undoBtn = createElement(
                'button',
                { className: 'action-btn undo-btn', title: I18n.t('userList.undoBtn') },
                '↶'
            );
            undoBtn.addEventListener('click', e => {
                e.stopPropagation();
                IGRadarEvents.handleUndoSingleUser(username, li);
            });
            actionsDiv.appendChild(undoBtn);
        }

        if (!isWhitelisted) {
            const wlBtn = createElement(
                'button',
                { className: 'action-btn whitelist-btn', title: I18n.t('userList.addToWhitelist') },
                '⭐'
            );
            wlBtn.addEventListener('click', e => {
                e.stopPropagation();
                IGRadarEvents.handleAddToWhitelistFromList(username, wlBtn);
            });
            actionsDiv.appendChild(wlBtn);
        }

        li.appendChild(actionsDiv);
        el.userListEmpty.style.display = 'none';
        el.userList.appendChild(li);

        if (el.userList.children.length > Constants.LIMITS.MAX_USER_LIST_DISPLAY) {
            el.userList.removeChild(el.userList.firstChild);
        }
        el.userList.scrollTop = el.userList.scrollHeight;
    }

    /** Clears all entries from the user list panel. */
    function clearUserList() {
        el.userList.innerHTML = '';
        displayedUsers.clear();
        el.userListEmpty.style.display = '';
    }

    async function loadProcessedUsers() {
        clearUserList();
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.RUN_ACTIVITY]);
        for (const entry of data[Constants.STORAGE_KEYS.RUN_ACTIVITY] || []) {
            if (!entry || typeof entry.username !== 'string' || typeof entry.action !== 'string') {
                continue;
            }
            await addUserToList(entry.username, entry.action, entry.timestamp);
        }
    }

    // ─── MESSAGE-DRIVEN UI UPDATES ────────────────────────────────────────────

    /**
     * Handles a STATUS_UPDATE message by updating counters, status bar,
     * and button state.
     * @param {Object} data - the full STATUS_UPDATE message object
     */
    function handleStatusUpdate(data) {
        if (typeof data.scanPaused === 'boolean') scanPaused = data.scanPaused;
        lastRunInterrupted = [
            Constants.STATUS.STOPPED,
            Constants.STATUS.RATE_LIMIT,
            Constants.STATUS.ERROR
        ].includes(data.status);
        if (data.sessionCount !== undefined) {
            IGRadarAccountStorage.get([Constants.STORAGE_KEYS.IS_PREMIUM]).then(d => {
                const isPremium = d[Constants.STORAGE_KEYS.IS_PREMIUM] || false;
                const limit     = isPremium
                    ? Constants.LIMITS.PREMIUM_DAILY_LIMIT
                    : Constants.LIMITS.FREE_DAILY_LIMIT;
                el.sessionCount.textContent = `${data.sessionCount}/${limit}`;
            });
        }
        if (data.totalUnfollowed !== undefined) {
            el.totalCount.textContent = data.totalUnfollowed;
        }

        switch (data.status) {
            case Constants.STATUS.STARTED:
                clearRateLimitAlert();
                if (data.scanOnly) scanPaused = false;
                setRunning(true, data.scanOnly);
                updateStatus('active', I18n.t(data.scanOnly ? 'status.scanning' : 'status.processing'));
                break;
            case Constants.STATUS.SCANNING:
                setRunning(true, data.scanOnly);
                if (data.phase === 'buildingFollowers') {
                    updateStatus('active', I18n.t('scan.readingFollowers', { count: data.followerCount || 0 }));
                } else {
                    updateStatus('active', I18n.t('scan.readingFollowing', { count: data.totalScanned || 0 }));
                }
                break;
            case Constants.STATUS.UNFOLLOWED:
                updateStatus('active', I18n.t('scan.unfollowed', { username: data.username || '—' }));
                break;
            case Constants.STATUS.STOPPED:
                updateStatus('stopped', `⏸ ${I18n.t('status.stopped')}`);
                setRunning(false);
                break;
            case Constants.STATUS.COMPLETED:
                updateStatus('ready', I18n.t(data.scanOnly ? 'scan.completed' : 'scan.unfollowCompleted'));
                setRunning(false);
                if (data.scanOnly) loadScanResults().catch(console.error);
                break;
            case Constants.STATUS.LIMIT_REACHED:
                updateStatus('stopped', `🚫 ${I18n.t('alerts.dailyLimitReached')}`);
                el.limitReachedAlert.style.display = 'block';
                sessionLimitReached = true;
                setRunning(false);
                break;
            case Constants.STATUS.READY:
            case Constants.STATUS.IDLE:
                updateStatus('ready', '');
                setRunning(false);
                break;
            case Constants.STATUS.RATE_LIMIT:
                handleRateLimitMessage(data);
                break;
            case Constants.STATUS.ERROR: {
                const errorKeys = {
                    followers_scan_incomplete: 'status.followersScanIncomplete',
                    run_lock_lost: 'status.runLockLost',
                    account_changed: 'status.accountChanged',
                    auth_required: 'status.authRequired',
                    challenge_required: 'status.challengeRequired',
                    network_error: 'status.networkError',
                    server_error: 'status.serverError',
                    invalid_response: 'status.invalidResponse',
                    api_error: 'status.apiError'
                };
                const reasonKeys = {
                    missing_friendship_status: 'status.relationshipCheckFailed',
                    relationship_change_not_applied: 'status.relationshipChangeNotApplied'
                };
                const messageKey = reasonKeys[data.apiReason] ||
                    errorKeys[data.message] || 'status.error';
                const diagnostic = data.message === 'invalid_response' &&
                    !reasonKeys[data.apiReason] &&
                    (data.apiEndpoint || data.apiReason)
                    ? ` [${[data.apiEndpoint, data.apiReason, data.httpStatus]
                        .filter(Boolean).join(' / ')}]`
                    : '';
                updateStatus(
                    'stopped',
                    `⚠️ ${I18n.t(messageKey)}${diagnostic}`
                );
                setRunning(false);
                break;
            }
            default:
                break;
        }
        loadStats();
    }

    function clearRateLimitAlert() {
        clearInterval(rateLimitInterval);
        rateLimitData = null;
        el.rateLimitAlert.style.display = 'none';
    }

    function renderRateLimitAlert() {
        if (!rateLimitData) return;
        const { until, httpStatus, phase, endpoint } = rateLimitData;
        const stage = {
            followers: 'scan.limitedFollowers',
            following: 'scan.limitedFollowing',
            unfollow: 'scan.limitedUnfollow',
            unfollow_fallback: 'scan.limitedUnfollow'
        }[phase || endpoint] || 'alerts.rateLimitDesc';
        el.rateLimitText.textContent = [
            I18n.t(stage) + (httpStatus ? ` (HTTP ${httpStatus})` : ''),
            scanPaused ? I18n.t('scan.resumeSaved') : ''
        ].filter(Boolean).join(' ');
        const seconds = Math.ceil((until - Date.now()) / 1000);
        if (seconds > 0) {
            const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            el.rateLimitCountdown.textContent = I18n.t('scan.retryAfter', { time: countdown });
        } else {
            clearInterval(rateLimitInterval);
            el.rateLimitCountdown.textContent = I18n.t('scan.manualRetry');
        }
        updateRunButtons();
    }

    function handleRateLimitMessage(data) {
        clearInterval(rateLimitInterval);
        rateLimitData = data;
        el.rateLimitAlert.style.display = 'block';
        if (typeof data.scanPaused === 'boolean') scanPaused = data.scanPaused;
        updateStatus('stopped', '');
        setRunning(false);
        renderRateLimitAlert();
        if (data.until > Date.now()) rateLimitInterval = setInterval(renderRateLimitAlert, 1000);
    }

    // ─── PREMIUM UI ───────────────────────────────────────────────────────────

    /**
     * Updates the premium tab to reflect the current license status.
     * @param {boolean} isPremium
     * @param {string|null} email - email from Gumroad purchase
     */
    function renderPremiumStatus(isPremium, email) {
        if (!el.premiumBadge) return;

        // Always set the Gumroad buy link
        if (el.buyOnGumroadBtn) {
            el.buyOnGumroadBtn.href =
                `https://cayliverse.gumroad.com/l/${Constants.GUMROAD.PRODUCT_PERMALINK}`;
        }
        if (el.manageSubscriptionLink) {
            el.manageSubscriptionLink.href = Constants.GUMROAD.MANAGE_URL;
        }

        if (isPremium) {
            el.premiumBadge.textContent = I18n.t('premium.activeBadge');
            el.premiumBadge.className   = 'premium-badge premium-badge--active';
            el.premiumBadge.setAttribute('data-i18n', 'premium.activeBadge');
            if (email) {
                el.premiumEmail.textContent   = email;
                el.premiumEmail.style.display = 'block';
            }
            el.licenseForm.style.display       = 'none';
            el.deactivateWrapper.style.display = 'block';
            if (el.buyWrapper) el.buyWrapper.style.display = 'none';
            // Unlock CSV export
            if (el.exportCsvBtn) {
                el.exportCsvBtn.disabled = false;
                el.exportCsvBtn.classList.remove('btn--locked');
            }
            if (el.exportCsvLock) el.exportCsvLock.style.display = 'none';
        } else {
            el.premiumBadge.textContent = I18n.t('premium.freeBadge');
            el.premiumBadge.className   = 'premium-badge premium-badge--free';
            el.premiumBadge.setAttribute('data-i18n', 'premium.freeBadge');
            el.premiumEmail.style.display      = 'none';
            el.licenseForm.style.display       = 'block';
            el.deactivateWrapper.style.display = 'none';
            if (el.buyWrapper) el.buyWrapper.style.display = 'block';
            // Lock CSV export
            if (el.exportCsvBtn) {
                el.exportCsvBtn.disabled = false; // clickable so we can redirect to Premium tab
                el.exportCsvBtn.classList.add('btn--locked');
            }
            if (el.exportCsvLock) el.exportCsvLock.style.display = 'block';
        }
    }

    /**
     * Enables or disables the activate button and shows a loading state.
     * @param {boolean} loading
     */
    function setLicenseLoading(loading) {
        if (!el.activateLicenseBtn) return;
        el.activateLicenseBtn.disabled = loading;
        el.activateLicenseBtn.textContent = loading
            ? '⏳'
            : I18n.t('premium.activateBtn');
    }

    /**
     * Shows a success or error message below the license input.
     * @param {boolean} success
     * @param {string} messageKey - i18n key for the message text
     */
    function showLicenseResult(success, messageKey) {
        if (!el.licenseStatus) return;
        el.licenseStatus.textContent = I18n.t(messageKey);
        el.licenseStatus.className   = `license-status license-status--${success ? 'success' : 'error'}`;
        el.licenseStatus.style.display = 'block';
    }

    // ─── WATCH LIST ───────────────────────────────────────────────────────────

    /**
     * Keeps new-follow events inside [watchStartedAt, watchStartedAt+24h] or rolling 24h (legacy).
     * @param {Array<Object>} list
     * @returns {Array<Object>}
     */
    function pruneWatchListEntries(list) {
        const WL = Constants.WATCH_LIST;
        return list.map(entry => ({
            ...entry,
            recentNewFollows: (entry.recentNewFollows || []).filter(x => {
                if (entry.watchStartedAt != null) {
                    const end = entry.watchStartedAt + WL.NEW_FOLLOW_RETENTION_MS;
                    return x.detectedAt >= entry.watchStartedAt && x.detectedAt <= end;
                }
                return x.detectedAt > Date.now() - WL.NEW_FOLLOW_RETENTION_MS;
            })
        }));
    }

    /**
     * Reads watch list from storage, prunes stale events, persists, and renders.
     */
    async function loadWatchList() {
        if (!el.watchList) return;
        try {
            await IGRadarWatchlistLimits.enforceStorageLimit();
        } catch (err) {
            console.error('[IGRadar] enforceStorageLimit in popup', err);
        }
        const data = await IGRadarAccountStorage.get([Constants.STORAGE_KEYS.WATCH_LIST]);
        let list   = data[Constants.STORAGE_KEYS.WATCH_LIST] || [];
        list       = pruneWatchListEntries(list);
        await IGRadarAccountStorage.set({ [Constants.STORAGE_KEYS.WATCH_LIST]: list });
        renderWatchList(list);
        if (el.watchSlotLimitHint) {
            el.watchSlotLimitHint.textContent = I18n.t('watch.slotLimitHint', {
                freeMax:    Constants.WATCH_LIST.MAX_ENTRIES_FREE,
                premiumMax: Constants.WATCH_LIST.MAX_ENTRIES_PREMIUM
            });
        }
    }

    /**
     * @param {Array<Object>} list
     */
    function renderWatchList(list) {
        if (!el.watchList || !el.watchListEmpty) return;
        el.watchList.innerHTML = '';
        if (!list.length) {
            el.watchListEmpty.style.display = 'block';
            return;
        }
        el.watchListEmpty.style.display = 'none';

        for (const entry of list) {
            const newCount = (entry.recentNewFollows || []).length;
            const following  = entry.followingCount != null
                ? entry.followingCount
                : (entry.lastFollowingIds || []).length;
            const lastCheck  = entry.lastCheckedAt
                ? new Date(entry.lastCheckedAt).toLocaleString(I18n.getLocale())
                : '—';

            const li = createElement('li', {
                className: 'watch-list__item',
                dataset:   { username: entry.username }
            });

            const header = createElement('div', {
                className:   'watch-list__header',
                role:        'button',
                tabIndex:    '0',
                'aria-expanded': 'false'
            });
            const titleRow = createElement('div', { className: 'watch-list__title-row' });
            titleRow.appendChild(createElement('span', {
                className: 'watch-list__username'
            }, `@${entry.username}`));
            const meta = createElement('span', { className: 'watch-list__meta' });
            meta.appendChild(document.createTextNode(
                I18n.t('watch.followingCount', { count: following })
            ));
            meta.appendChild(document.createTextNode(' · '));
            meta.appendChild(document.createTextNode(
                I18n.t('watch.newLast24', { count: newCount })
            ));
            if (entry.partialSnapshot ||
                entry.error === 'snapshot_incomplete' || entry.error === 'snapshot_failed') {
                meta.appendChild(document.createTextNode(' · '));
                const partial = createElement('span', { className: 'watch-list__partial' });
                partial.textContent = I18n.t('watch.partialBadge');
                meta.appendChild(partial);
            }
            titleRow.appendChild(meta);
            header.appendChild(titleRow);
            const sub = createElement('div', { className: 'watch-list__sub' },
                `${I18n.t('watch.lastCheck')}: ${lastCheck}`);
            header.appendChild(sub);

            const detail = createElement('div', {
                className: 'watch-list__detail',
                hidden:    ''
            });
            const uniq = [];
            const seen = new Set();
            for (const ev of entry.recentNewFollows || []) {
                if (seen.has(ev.username)) continue;
                seen.add(ev.username);
                uniq.push(ev.username);
            }
            if (uniq.length) {
                const ul = createElement('ul', { className: 'watch-list__new-list' });
                for (const u of uniq) {
                    ul.appendChild(createElement('li', {}, `@${u}`));
                }
                detail.appendChild(ul);
            } else {
                detail.appendChild(createElement('p', {
                    className: 'watch-list__no-new'
                }, I18n.t('watch.noNewFollows')));
            }

            const actions = createElement('div', { className: 'watch-list__actions' });
            actions.appendChild(createElement('button', {
                type:            'button',
                className:       'btn btn-secondary btn--small',
                dataset:         { watchRefresh: entry.username },
                'aria-label':    I18n.t('watch.refreshOneAria', { username: entry.username })
            }, I18n.t('watch.refreshOne')));
            actions.appendChild(createElement('button', {
                type:            'button',
                className:       'btn btn-danger btn--small',
                dataset:         { watchRemove: entry.username },
                'aria-label':    I18n.t('watch.removeAria', { username: entry.username })
            }, I18n.t('watch.remove')));

            li.appendChild(header);
            li.appendChild(detail);
            li.appendChild(actions);
            el.watchList.appendChild(li);
        }
    }

    /**
     * @param {string} messageKey - i18n key or literal fallback
     * @param {boolean} isError
     */
    function showWatchMessage(messageKey, isError, replacements = {}) {
        if (!el.watchMessage) return;
        const text = messageKey.includes('.')
            ? I18n.t(messageKey, replacements)
            : messageKey;
        el.watchMessage.textContent       = text;
        el.watchMessage.className         = `watch-message${isError ? ' watch-message--error' : ''}`;
        el.watchMessage.style.display     = 'block';
    }

    function hideWatchMessage() {
        if (el.watchMessage) el.watchMessage.style.display = 'none';
    }

    /**
     * @param {boolean} loading
     */
    function setWatchListLoading(loading) {
        if (el.watchAddBtn) el.watchAddBtn.disabled = loading;
        if (el.watchRefreshAllBtn) el.watchRefreshAllBtn.disabled = loading;
        if (el.watchList) {
            el.watchList.querySelectorAll('[data-watch-refresh]').forEach(btn => {
                btn.disabled = loading;
            });
        }
    }

    return {
        cacheElements,
        el,
        createElement,
        switchTab,
        handleTabKeyboard,
        updateStatus,
        updateUndoButton,
        setRunning,
        canRemoveWhitelist,
        updateWhitelistRemoveButton,
        setInstagramTab,
        clearUserList,
        loadProcessedUsers,
        loadStats,
        loadKeywords,
        loadWhitelist,
        loadTheme,
        loadScanResults,
        setUnfollowConfirmation,
        hideReviewPrompt,
        renderRateLimitAlert,
        loadUndoQueue,
        renderKeywordList,
        renderWhitelistList,
        applyTheme,
        renderChart,
        handleExportCsv,
        addUserToList,
        handleStatusUpdate,
        handleRateLimitMessage,
        renderPremiumStatus,
        setLicenseLoading,
        showLicenseResult,
        loadWatchList,
        renderWatchList,
        pruneWatchListEntries,
        showWatchMessage,
        hideWatchMessage,
        setWatchListLoading
    };
})();
