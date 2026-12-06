/**
 * @fileoverview Instagram Unfollow Radar - Popup Entry Point
 * @description Initialises the popup, wires modules together, and routes
 *   incoming background messages to the appropriate UI handlers.
 *   All DOM manipulation lives in ui.js; all event handlers live in events.js.
 * @version 2.0.0
 */

(function() {
    'use strict';

    // ─── MESSAGE ROUTER ───────────────────────────────────────────────────────

    /**
     * Routes messages relayed from the content script through the background
     * service worker to the correct UI handler.
     * @param {Object} message
     */
    let currentTabId = null;
    let receivedStatus = false;

    function handleMessage(message, sender) {
        if (sender?.tab && sender.tab.id !== currentTabId) return;
        if (message.userId && message.userId !== IGRadarAccountStorage.getScope()) return;
        switch (message.type) {
            case Constants.MESSAGE_TYPES.STATUS_UPDATE:
                receivedStatus = true;
                IGRadarUI.handleStatusUpdate(message);
                break;
            case Constants.MESSAGE_TYPES.USER_PROCESSED:
                IGRadarUI.addUserToList(
                    message.data.username,
                    message.data.action,
                    message.data.timestamp
                );
                IGRadarUI.loadUndoQueue();
                break;
            default:
                break;
        }
    }

    // ─── PREMIUM LOADER ───────────────────────────────────────────────────────

    /**
     * Reads premium status from storage and renders the premium tab badge.
     */
    async function loadPremiumStatus() {
        try {
            await IGRadarGumroadLicense.revalidate();
        } catch (err) {
            console.error('[IGRadar] Premium status refresh failed:', err);
        }
        const data      = await IGRadarAccountStorage.get([
            Constants.STORAGE_KEYS.IS_PREMIUM,
            Constants.STORAGE_KEYS.LICENSE_KEY,
            Constants.STORAGE_KEYS.LICENSE_EMAIL
        ]);
        const isPremium = data[Constants.STORAGE_KEYS.IS_PREMIUM]    || false;
        const email     = data[Constants.STORAGE_KEYS.LICENSE_EMAIL]  || null;
        const licenseKey = data[Constants.STORAGE_KEYS.LICENSE_KEY]   || null;
        IGRadarUI.renderPremiumStatus(isPremium, email);
        return { isPremium, email, licenseKey };
    }

    async function syncPremiumStatus(tab, isOnInstagram) {
        const premiumState = await loadPremiumStatus();
        await IGRadarUI.loadStats();
        if (isOnInstagram) {
            try {
                await chrome.tabs.sendMessage(tab.id, {
                    action: Constants.ACTIONS.UPDATE_LICENSE,
                    isPremium: premiumState.isPremium,
                    licenseKey: premiumState.licenseKey,
                    licenseEmail: premiumState.email
                });
            } catch (_) {}
        }
    }

    // ─── INIT ─────────────────────────────────────────────────────────────────

    async function init() {
        IGRadarUI.cacheElements();
        await IGRadarUI.loadTheme();
        await I18n.init();

        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        currentTabId = tab?.id;
        IGRadarEvents.setCurrentTab(tab);

        const isOnInstagram = !!tab?.url?.startsWith('https://www.instagram.com/');

        if (!isOnInstagram) {
            IGRadarUI.updateStatus('ready', I18n.t('scan.openInstagramHint'));
        }

        let statusResponse = null;
        if (isOnInstagram) {
            try {
                statusResponse = await chrome.tabs.sendMessage(tab.id, {
                    action: Constants.ACTIONS.GET_STATUS
                });
                if (statusResponse?.success && statusResponse.userId) {
                    IGRadarAccountStorage.setScope(statusResponse.userId);
                    await IGRadarAccountStorage.migrateLegacy();
                }
            } catch (_) {}
        }

        chrome.runtime.onMessage.addListener(handleMessage);

        await Promise.all([
            IGRadarUI.loadStats(),
            IGRadarUI.loadKeywords(),
            IGRadarUI.loadWhitelist(),
            IGRadarUI.loadUndoQueue(),
            IGRadarUI.loadProcessedUsers(),
            IGRadarUI.loadScanResults().catch(console.error)
        ]);

        IGRadarEvents.setup();

        if (isOnInstagram && !receivedStatus) {
            if (statusResponse?.success && statusResponse.userId) {
                if (statusResponse.statusData) {
                    IGRadarUI.handleStatusUpdate(statusResponse.statusData);
                }
                const isRateLimited = statusResponse.statusData &&
                    statusResponse.statusData.status === Constants.STATUS.RATE_LIMIT;
                IGRadarUI.setRunning(!!statusResponse.isRunning && !isRateLimited, statusResponse.statusData?.scanOnly);
            } else {
                const key = statusResponse?.success ? 'status.authRequired' : 'scan.connectionUnavailable';
                IGRadarUI.updateStatus('error', `⚠️ ${I18n.t(key)}`);
            }
        }
        IGRadarUI.setInstagramTab(isOnInstagram);
        syncPremiumStatus(tab, isOnInstagram).catch(console.error);
    }

    document.addEventListener('DOMContentLoaded', init);
})();
