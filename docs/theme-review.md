# DeadSec review

## Multi-router dashboard

[Vantage’s AP extension](https://github.com/anothaDev/luci-theme-vantage#installation) shows paired access points and their clients. Its [installation guide](https://github.com/anothaDev/luci-theme-vantage/blob/main/docs/INSTALL.md) describes SSH access. DeadSec uses usteer for clients and discovery, then asks each peer for read-only status from the browser. It can serve the same dashboard use case with different failure modes.

The [usteer client and node fields](https://github.com/openwrt/usteer/blob/master/ubus.c) and [remote node identifiers](https://github.com/openwrt/usteer/blob/master/remote.c) match the assumptions in [devices.js](../luci-theme-deadsec/www/luci-static/resources/deadsec/devices.js). I have not tested discovery, certificate trust or roaming on the physical routers. The demo supplies simulated data directly.

### Fixes in [home.js](../luci-theme-deadsec/www/luci-static/resources/view/deadsec/home.js)

- Status replies are checked before rendering. An invalid response hides that peer’s metrics and preserves the last good timestamp. Network failures no longer imply that a different image is required.
- The map and peer cards follow the page protocol. Wi-Fi tiles use the registered `admin/network/wifi` route.
- Traffic compares matching radio IDs across consecutive samples. New, reset and missing counters cannot contribute their lifetime totals to a single interval.
- Peers that stop advertising remain visible while they respond over Ethernet. Discovery still requires an advertised radio after a fresh page load.
- The browser shows last-seen times and keeps up to 20 router and band changes in memory. See [regression tests](../tests/peers.mjs) and [the dashboard notes](../README.md#router-status-and-roaming-history).

## Features worth borrowing

The C6 has 448 KiB writable with a 384 KiB minimum. Image allocation moves in 64 KiB steps. The following ideas are proposals. The first item is implemented. None of the referenced packages was installed.

| Order | Inspiration | Adaptation |
| --- | --- | --- |
| 1 | [Vantage AP dashboard](https://github.com/anothaDev/luci-theme-vantage) | Show the last successful sample time per router, stale state and device counts. Track roam events in this tab by comparing successive client snapshots. Short roams between snapshots can be missed. |
| 2 | [Fluent theme](https://github.com/LazuliKao/luci-theme-fluent) | Add a browser-local motion switch for full or minimal animation. Always honor system reduced motion. |
| 3 | [Argon](https://github.com/jerrykuku/luci-theme-argon) | Add a system colour option and selectable CSS login patterns using the existing dots and pixel art. Keep media off flash. |
| 4 | [nlbwmon](https://github.com/jow-/nlbwmon) | A browser can total sampled WAN bytes while the page is open. Label these session estimates. Accurate monthly usage by device requires router-side accounting and a separate build and write-budget test. |
| 5 | [WiFi Schedule](https://github.com/openwrt/luci/blob/master/applications/luci-app-wifischedule/README.md) | Preview schedules and warn about losing wireless access. Actual switching needs router-side scheduling and a recovery plan for the AP. |

The login screen and top bar now share a motion preference stored in this browser.
