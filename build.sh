#!/bin/bash
# Builds the theme's package for any OpenWrt 25.12 router, into out/.
# Run on x86_64 Linux or WSL: bash build.sh
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
. "$ROOT/config.env"
# With nix installed, get a missing zstd from there.
NIX=$(command -v nix || echo /nix/var/nix/profiles/default/bin/nix)
if ! command -v zstd >/dev/null && [ -z "${IN_BUILD_SHELL:-}" ] && [ -x "$NIX" ]; then
	export IN_BUILD_SHELL=1
	exec "$NIX" --extra-experimental-features 'nix-command flakes' shell nixpkgs#zstd -c bash "$ROOT/build.sh" "$@"
fi
for c in curl zstd tar unshare; do
	command -v $c >/dev/null || { echo "Missing tool: $c"; exit 1; }
done
WORK=${DEADSEC_WORK:-$HOME/.cache/luci-theme-deadsec}   # on the Linux disk: /mnt/c is slow and ignores case
mkdir -p "$WORK"; cd "$WORK"

# OpenWrt's own package tool comes with its Image Builder. Any router's will do; this one is small.
base=https://downloads.openwrt.org/releases/$OPENWRT_VERSION/targets/ramips/mt76x8
ib=openwrt-imagebuilder-$OPENWRT_VERSION-ramips-mt76x8.Linux-x86_64
sha=$(curl -fsSL --retry 5 "$base/sha256sums" | awk -v f="*$ib.tar.zst" '$2 == f {print $1}')
[ -n "$sha" ] || { echo "No Image Builder found for $OPENWRT_VERSION"; exit 1; }
# Resumes dropped or stalled downloads, stops on a wrong checksum
for _ in $(seq 30); do
	echo "$sha  $ib.tar.zst" | sha256sum -c --status 2>/dev/null && break
	curl --http1.1 -fsSL --connect-timeout 20 --speed-limit 1000 --speed-time 20 -C - -o "$ib.tar.zst" "$base/$ib.tar.zst" || sleep 2
done
echo "$sha  $ib.tar.zst" | sha256sum -c - || { echo "Download failed. Delete $WORK/$ib.tar.zst and retry."; exit 1; }
rm -rf "$ib"; tar --zstd -xf "$ib.tar.zst"; cd "$ib"

bash "$ROOT/pack.sh"
mkdir -p "$ROOT/out"
cp packages/luci-theme-deadsec-"$THEME_VERSION".apk "$ROOT/out/"
cd "$ROOT"; sha256sum out/luci-theme-deadsec-"$THEME_VERSION".apk
