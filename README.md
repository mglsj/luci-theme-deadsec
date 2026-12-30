# DeadSec

A dark, fast admin theme for OpenWrt's LuCI.

![DeadSec demo showing the animated login, Wi-Fi settings, roaming history and access point recovery](docs/deadsec.gif)

The GIF uses simulated devices. You can also [try it without a router](#try-it-without-a-router).

## Install

You need a router with OpenWrt 25.12 and LuCI. The package is about 100 KB unpacked.

1. Download `luci-theme-deadsec-….apk` from this repo's **Releases** page, or [build it](#build-the-package).
2. In a terminal (PowerShell works), in the folder with the file, copy it to the router and install it. Use your router's address:

   ```bash
   scp -O luci-theme-deadsec-1.0-r1.apk root@192.168.1.1:/tmp/deadsec.apk
   ssh root@192.168.1.1 "apk add --allow-untrusted /tmp/deadsec.apk"
   ```

3. Log out of the admin page and in again.

The package isn't signed, hence `--allow-untrusted`. LuCI's **Upload Package** button refuses unsigned packages, so it doesn't work here.

- To update, install the newer file the same way.
- To remove it: `ssh root@192.168.1.1 "apk del luci-theme-deadsec"`. LuCI goes back to another installed theme.
- To choose the accent, for example to tell two routers apart: System > Accent color. Blue (the default), green, orange, purple or cyan. The choice is stored on the router.
- The other themes stay installed. Switch in **System → System → Language and Style**.
- A firmware upgrade removes it, like any package you add yourself. Install it again afterwards.
- The list of Wi-Fi devices, the network map's devices and the view of other routers need `usteer`: `apk update && apk add luci-app-usteer`. The rest works without it.
- The Dashboard's network ports show on routers with a `swconfig` switch, such as the two it was written for.

It was written for a TP-Link Archer C6 v2 (main router) and Archer C20 v5 (access point). The package was tested on a copy of OpenWrt 25.12.7's file system, not yet on other routers.

## What it does

The layout is inspired by [Vantage](https://github.com/anothaDev/luci-theme-vantage) and the look by the menus of [Watch Dogs 2](https://www.gameuidatabase.com/gameData.php?id=47): black, square, selections in your accent color, green values and a dithered backdrop. The code is this repo's own. This is an unofficial fan theme, not connected to Ubisoft.

- If you have several routers, each one's Dashboard also shows the others: speed, processor, memory, Wi-Fi and ports, with a button to open it. There is nothing to pair or set up; all of them need this theme and `usteer`. For this, each router answers a read-only status request from pages on the home network without a login. It contains the router's name, model, load, memory, traffic totals, device counts and port states, but no connected devices, addresses, Wi-Fi names or passwords.
- No web fonts, images or libraries. Only the Dashboard sends background requests. The fixed-width type uses a font your device already has.
- **Dashboard** is a live overview, laid out like [Vantage](https://github.com/anothaDev/luci-theme-vantage)'s: one line saying whether all is well, tiles for speed, processor, memory, Wi-Fi, weakest signal and storage, a map of your routers with the devices on each, a traffic graph, network ports and devices. Tiles link to their settings; tap a device for its details. It refreshes every 3 seconds while its tab is visible, and the graph starts when you open the page. On an access point, traffic between two cabled devices isn't counted.
- **Network → Wi-Fi password** has only the name, password and on/off for each band. Routers don't share these settings, so change them on each.
- The menu works like Vantage's: Dashboard, Status, System and Network open in place, with each page's tabs below it. **Collapse menu** leaves only icons, whose lists open beside them; smaller windows always do that, and phones get the icons along the bottom. The top bar shows where you are and has search (Ctrl+K or `/`), light or dark, and log out.
- Tables show every column on phones too, as labelled cards.
- **Status → Overview** has an extra section, **Wi-Fi devices on all routers**: each device's name, address, router, band and signal, and which other radios hear it. The data comes from `usteer`.
- The network map shows downloads in green and uploads in magenta. Moving squares indicate activity in the latest traffic sample. They stop on idle links and when readings are unavailable. Their speed is illustrative. The numbers show the measured rates.
- Dark mode is the default. Every page shares a 30-second loop of dotted rings, pixel skulls, sunbursts, lightning bolts, diagonal stripes and diamonds. The background uses lower contrast after login to keep settings readable. **Pause motion** on the login screen or the top bar stops the animations while live readings continue. The browser remembers your choice across LuCI pages and the theme respects the system’s reduced-motion setting.
- It needs an up-to-date browser (web features in [Baseline](https://web.dev/baseline) 2026).

### Router status and roaming history

The dashboard asks each discovered peer for status every nine seconds. **Last seen** measures time since its last valid reply. A failed request or a sample older than 20 seconds hides the metrics until fresh data arrives. After discovery, a wired peer can keep replying even with both radios off. A peer that neither advertises radios nor answers for two minutes drops off the dashboard. A new page needs usteer to discover peers again.

**Roaming history** shows the latest 20 observed router or band changes, newest first. Times are detection times in the browser. The dashboard compares Wi-Fi devices every 30 seconds, so short moves can be missed. It skips gaps over 45 seconds and devices absent from the previous sample. History stays in page memory and clears on reload or when leaving the LuCI dashboard. It writes nothing to flash.

## Try it without a router

There are two demos. Neither connects to a router or ends up in the package.

**LuCI demo:** OpenWrt's real admin pages with this theme and made-up data. Use it to test the theme. It needs x86_64 Linux or WSL with `curl`, `python3` and `unshare`. The first start downloads about 7 MB of OpenWrt and one package.

```powershell
wsl -d Ubuntu -- bash demo/demo.sh
```

Open http://localhost:8088 and log in as `root` with the password `demo`. Ctrl+C stops it, and changes made in it are gone after a restart. Add words to see other situations:

| Add | To see |
| --- | --- |
| `c20` | An access point instead of the main router |
| `down` | The internet connection down |
| `cable` | One more device, connected by cable |
| `offline` | The other router not answering |

After changing the theme, copy it into the running demo and reload the page:

```powershell
wsl -d Ubuntu -- bash demo/demo.sh sync
```

Peer links in this demo open the corresponding page on the same local LuCI instance. Traffic, signals and devices are fixed or simulated, and pages that need real hardware stay mostly empty.

**Quick preview:** one page with simulated settings, without WSL. Run `node preview.mjs` from the repo root and open [the local dashboard](http://127.0.0.1:8175) or `out/preview.html`. Sign in with the prefilled demo credentials (`root` / `demo`). The dashboard and menu use the theme code. The other pages simulate LuCI locally, including Wi-Fi changes, the second router, diagnostics and reboot. Use sample values only. Reloading clears all changes. The demo never connects to a router and stays out of the package. Scroll below Network ports to move a phone, switch a tablet between bands, or disconnect and reconnect the AP. These controls trigger immediate simulated samples. Run `node --test tests/peers.mjs` for the polling and history regression tests.

## Build the package

You need x86_64 Linux or WSL with `curl`, `tar`, `zstd` and `unshare`. The first time, it downloads about 33 MB.

```bash
bash build.sh
```

The file goes to `out/`. For a new release, raise `THEME_VERSION` in `config.env` first.

To put the theme into your own images, run `bash PATH/TO/pack.sh` inside an unpacked [Image Builder](https://openwrt.org/docs/guide-user/additional-software/imagebuilder) and add `luci-theme-deadsec` to `PACKAGES`.

## Files

| Path | Purpose |
| --- | --- |
| `luci-theme-deadsec/` | The theme, laid out as on the router |
| `package/` | Scripts that run when the package is installed or removed |
| `config.env` | Theme version, and the OpenWrt version to build and test with |
| `build.sh` | Builds the package. `stage.sh` prepares the files and `pack.sh` packs them |
| `demo/` | LuCI demo with made-up data |
| `preview.mjs` | Quick preview |
| `tests/` | Tests for the dashboard's code: `node --test tests/peers.mjs` |
| `docs/` | The GIF and review notes |
