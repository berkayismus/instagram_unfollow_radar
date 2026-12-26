# Privacy Policy — Instagram Unfollow Radar

Last updated: December 26, 2026

## Overview

Instagram Unfollow Radar processes follower and following information inside the browser. The developer does not operate a server that receives this Instagram data. Premium activation uses Gumroad as described below.

## Data accessed

While you are signed in to Instagram, the extension:

- reads the `ds_user_id` and CSRF cookies needed for authenticated requests;
- requests follower, following, profile, follow, and unfollow data from `instagram.com`;
- compares account lists in browser memory.

The extension does not request your Instagram password, messages, posts, camera, microphone, location, or general browsing history.

## Data stored locally

The following may be stored in `chrome.storage.local`:

- whitelist and keyword filters;
- theme, language, active tab, and dry-run preferences;
- whether the Chrome Web Store review card was answered on this device;
- unfollow counters, timestamps, statistics, history, and undo queue;
- watched usernames, account IDs, following snapshots, and detected changes;
- Premium status, license key, and purchase email;
- temporary rate-limit, automation-lock, scan cursor, follower ID and username, and pending-queue state;
- usernames and display names in the last completed non-follower scan, along with its completion time;
- the account IDs and usernames in your follower list from the last completed scan, and the usernames missing compared with the scan before it, along with both scan times;
- the latest processed-user activity shown in the popup;
- the latest API diagnostic code, endpoint category, reason, HTTP status, and timestamp.

API diagnostics do not store Instagram response bodies, usernames, cookies, or request credentials.

The statistics reset button clears the total and last-run display, daily statistics, unfollow history, processed-user activity, and the saved follower list with its comparison. It does not reset the current 24-hour action quota, filters, watch list, license, or other settings. Other data can be removed through the relevant controls or by uninstalling the extension/clearing its storage.

Instagram-dependent data is stored in separate namespaces for each Instagram account ID used in the browser. Extension-wide preferences and Premium license state remain shared.

## External communication

The extension communicates with:

- `instagram.com` for the requested Instagram operations;
- `api.gumroad.com` when a user submits a Premium license and during periodic revalidation.

The Gumroad request includes the product identifier and license key. Gumroad may return purchase information such as the buyer email. Refer to Gumroad’s privacy policy for its processing practices.

The extension includes no analytics, advertising, tracking, or crash-reporting SDK.

## Permissions

| Permission | Purpose |
|---|---|
| `storage` | Store settings and operational data locally |
| `alarms` | Schedule periodic Premium license revalidation |
| `https://www.instagram.com/*` | Run the content script and call Instagram APIs |
| `https://api.gumroad.com/*` | Verify an optional Premium license |

## Data control

Removing the extension clears its local storage under normal Chrome behavior. Users may also clear extension data from Chrome settings. Billing and purchase records held by Gumroad must be managed through Gumroad.

## Contact

Questions can be submitted at [github.com/berkayismus/instagram_unfollow_radar/issues](https://github.com/berkayismus/instagram_unfollow_radar/issues).

This extension is independent and is not affiliated with Instagram or Meta Platforms, Inc.
