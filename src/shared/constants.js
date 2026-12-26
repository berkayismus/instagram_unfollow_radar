/**
 * @fileoverview Instagram Unfollow Radar - Shared Constants
 * @description Centralized, immutable configuration for the extension.
 *   All nested objects are recursively frozen so accidental mutation fails fast.
 * @version 2.0.0
 */

const Constants = (function () {
    'use strict';

    /**
     * Recursively freezes an object and all its enumerable nested objects.
     * Function-valued properties are left callable but their containing object
     * is still frozen (no new properties can be added/removed).
     * @template T
     * @param {T} obj
     * @returns {T}
     */
    function deepFreeze(obj) {
        for (const key of Object.getOwnPropertyNames(obj)) {
            const val = obj[key];
            if (val && typeof val === 'object') deepFreeze(val);
        }
        return Object.freeze(obj);
    }

    return deepFreeze({

        // ─── TIMING ──────────────────────────────────────────────────────────
        TIMING: {
            MIN_DELAY:            5000,
            MAX_DELAY:            10000,
            HUMAN_PAUSE_MIN:      5000,
            HUMAN_PAUSE_MAX:      15000,
            SESSION_DURATION:     24 * 60 * 60 * 1000,
            RUN_LOCK_TTL:         45 * 1000,
            RUN_LOCK_HEARTBEAT:   15 * 1000,
            CHECKPOINT_MAX_AGE:   24 * 60 * 60 * 1000,
            API_READ_RETRY_DELAY: 1000
        },

        // ─── LIMITS ──────────────────────────────────────────────────────────
        LIMITS: {
            MAX_SESSION:             100,
            MAX_UNDO_QUEUE:          10,
            HISTORY_RETENTION_DAYS:  30,
            MAX_USER_LIST_DISPLAY:   50,
            SCAN_PAGE_SIZE:          50,
            CHART_DAYS:              30,
            FREE_DAILY_LIMIT:        10,
            PREMIUM_DAILY_LIMIT:     500,
            API_READ_MAX_ATTEMPTS:   2
        },

        // ─── WATCH LIST (follow activity) ────────────────────────────────────
        WATCH_LIST: {
            MAX_ENTRIES_FREE:          1,
            MAX_ENTRIES_PREMIUM:       10,
            MAX_PAGES_PER_REFRESH:     10,
            NEW_FOLLOW_RETENTION_MS:   24 * 60 * 60 * 1000,
            /** Max extra "new" ids vs profile Δ before treating scan as unstable. */
            FOLLOW_COUNT_SLACK:        1,
            /** Bump to reset stored watch entries once (logic / false-positive fix). */
            ENTRY_SCHEMA:              4
        },

        // ─── GUMROAD ─────────────────────────────────────────────────────────
        GUMROAD: {
            PRODUCT_PERMALINK: 'vnzrgn',
            PRODUCT_ID:        'x9B1l0fMOk-c-DkjmdoA0Q==',
            VERIFY_URL:        'https://api.gumroad.com/v2/licenses/verify',
            MANAGE_URL:        'https://app.gumroad.com/library',
            REVALIDATE_INTERVAL: 12 * 60 * 60 * 1000,
            OFFLINE_GRACE_PERIOD: 72 * 60 * 60 * 1000
        },

        // ─── INSTAGRAM API ────────────────────────────────────────────────────
        API: {
            APP_ID:    '936619743392459',
            FOLLOWING: (userId) => `https://www.instagram.com/api/v1/friendships/${userId}/following/`,
            FOLLOWERS: (userId) => `https://www.instagram.com/api/v1/friendships/${userId}/followers/`,
            DESTROY:   (userId) => `https://www.instagram.com/api/v1/friendships/destroy/${userId}/`,
            CREATE:    (userId) => `https://www.instagram.com/api/v1/friendships/create/${userId}/`,
            WEB_DESTROY: (userId) => `https://www.instagram.com/web/friendships/${userId}/unfollow/`,
            WEB_CREATE:  (userId) => `https://www.instagram.com/web/friendships/${userId}/follow/`,
            FRIENDSHIP_STATUS: (userId) => `https://www.instagram.com/api/v1/friendships/show/${userId}/`,
            WEB_PROFILE_INFO: (username) =>
                `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`
        },

        // ─── UI ──────────────────────────────────────────────────────────────
        UI: {
            HUMAN_PAUSE_PROBABILITY: 0.1,
            /** Valid `data-tab` values for popup tab persistence */
            POPUP_TAB_IDS: ['main', 'filters', 'watch', 'stats', 'premium'],
            STORE_REVIEWS_URL: 'https://chromewebstore.google.com/detail/instagram-unfollow-radar/ncadolhpnfdjcbpageifkhjakmlncoab/reviews'
        },

        // ─── STORAGE KEYS ────────────────────────────────────────────────────
        STORAGE_KEYS: {
            SESSION_COUNT:    'igSessionCount',
            SESSION_START:    'igSessionStart',
            TOTAL_UNFOLLOWED: 'igTotalUnfollowed',
            LAST_RUN:         'igLastRun',
            KEYWORDS:         'igKeywords',
            WHITELIST:        'igWhitelist',
            DRY_RUN_MODE:     'igDryRunMode',
            UNDO_QUEUE:       'igUndoQueue',
            RATE_LIMIT_UNTIL: 'igRateLimitUntil',
            UNFOLLOW_STATS:   'igUnfollowStats',
            UNFOLLOW_HISTORY: 'igUnfollowHistory',
            THEME:            'igTheme',
            LANGUAGE:         'igLanguage',
            IS_PREMIUM:       'igIsPremium',
            LICENSE_KEY:      'igLicenseKey',
            LICENSE_EMAIL:    'igLicenseEmail',
            LICENSE_LAST_CHECK: 'igLicenseLastCheck',
            LICENSE_GRACE_UNTIL: 'igLicenseGraceUntil',
            LICENSE_STATUS:     'igLicenseStatus',
            WATCH_LIST:       'igWatchList',
            POPUP_ACTIVE_TAB: 'igPopupActiveTab',
            REVIEW_PROMPT_ANSWERED: 'igReviewPromptAnswered',
            ACTIVE_RUN_LOCK:  'igActiveRunLock',
            RUN_CHECKPOINT:   'igRunCheckpoint',
            SCAN_CHECKPOINT:  'igScanCheckpoint',
            SCAN_SNAPSHOT:    'igScanSnapshot',
            FOLLOWER_BASELINE: 'igFollowerBaseline',
            LOST_FOLLOWERS:   'igLostFollowers',
            RUN_ACTIVITY:     'igRunActivity',
            API_DIAGNOSTIC:   'igApiDiagnostic'
        },

        // ─── MESSAGE TYPES ────────────────────────────────────────────────────
        MESSAGE_TYPES: {
            STATUS_UPDATE:  'STATUS_UPDATE',
            USER_PROCESSED: 'USER_PROCESSED'
        },

        // ─── ACTIONS ─────────────────────────────────────────────────────────
        ACTIONS: {
            START:            'START',
            STOP:             'STOP',
            GET_STATUS:       'GET_STATUS',
            UPDATE_KEYWORDS:  'UPDATE_KEYWORDS',
            TOGGLE_DRY_RUN:   'TOGGLE_DRY_RUN',
            UNDO_LAST:        'UNDO_LAST',
            UNDO_SINGLE:      'UNDO_SINGLE',
            UPDATE_LICENSE:   'UPDATE_LICENSE',
            WATCH_LIST_GET:     'WATCH_LIST_GET',
            WATCH_LIST_ADD:     'WATCH_LIST_ADD',
            WATCH_LIST_REMOVE:  'WATCH_LIST_REMOVE',
            WATCH_LIST_REFRESH: 'WATCH_LIST_REFRESH',
            ACQUIRE_RUN_LOCK:    'ACQUIRE_RUN_LOCK',
            RENEW_RUN_LOCK:      'RENEW_RUN_LOCK',
            RELEASE_RUN_LOCK:    'RELEASE_RUN_LOCK'
        },

        // ─── STATUS ──────────────────────────────────────────────────────────
        STATUS: {
            READY:         'ready',
            IDLE:          'idle',
            STARTED:       'started',
            SCANNING:      'scanning',
            UNFOLLOWED:    'unfollowed',
            STOPPED:       'stopped',
            COMPLETED:     'completed',
            LIMIT_REACHED: 'limit_reached',
            RATE_LIMIT:    'rate_limit',
            ERROR:         'error'
        },

        // ─── USER ACTIONS ─────────────────────────────────────────────────────
        USER_ACTIONS: {
            UNFOLLOWED: 'unfollowed',
            DRY_RUN:    'dry-run',
            MANUAL:     'manual'
        },

        // ─── THEMES ──────────────────────────────────────────────────────────
        THEMES: {
            LIGHT: 'light',
            DARK:  'dark'
        },

        // ─── LOCALES ─────────────────────────────────────────────────────────
        LOCALES: {
            TR:      'tr',
            EN:      'en',
            DEFAULT: 'tr'
        }
    });
})();

if (typeof window !== 'undefined') window.Constants = Constants;
