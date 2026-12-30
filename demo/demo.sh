#!/bin/bash
# Runs OpenWrt's real admin pages with this repo's theme and made-up data. No router is involved.
# Run on x86_64 Linux or WSL:
#   bash demo/demo.sh [c6|c20] [down] [cable] [offline]
#     c6, c20   which router to show (default c6)
#     down      the internet connection is down (c6 only)
#     cable     one more device, on a cable (c6 only)
#     offline   the other router doesn't answer
#   bash demo/demo.sh sync    copy theme changes into the running demo, then reload the page
# Then open http://localhost:8088 and log in as root with the password demo. Ctrl+C stops it.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
. "$ROOT/config.env"
PORT=${PORT:-8088}
WORK=${DEMO_WORK:-$HOME/owrt-demo}
R=$WORK/root
for c in curl python3 unshare; do
	command -v $c >/dev/null || { echo "Missing tool: $c"; exit 1; }
done

sync_theme() {
	rm -rf "$WORK/theme"; bash "$ROOT/stage.sh" "$WORK/theme"
	# Only one LuCI instance is running. Keep peer navigation on localhost.
	# Leave the status URL alone so the mock in data.py can intercept it.
	sed -i -E "s|(href: )'//%s/'[.]format\\([^)]+\\)|\\1'/'|g; s|open = '//%s/cgi-bin/luci/admin/'[.]format\\(ip\\)|open = '/cgi-bin/luci/admin/'|" \
		"$WORK/theme/www/luci-static/resources/view/deadsec/home.js"
	sed -i "s/pkgs_update_time += '-/pkgs_update_time += '-demo-/" \
		"$WORK/theme/usr/share/ucode/luci/template/themes/deadsec/header.ut"
	cp -r "$WORK/theme/." "$R/"
	rm -rf "$R"/tmp/luci-*
}

if [ "${1:-}" = sync ]; then
	[ -d "$R/mock" ] || { echo "Start the demo first."; exit 1; }
	sync_theme; echo "Theme copied. Reload the page."; exit
fi
python3 "$ROOT/demo/data.py" --check "$@"
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
	echo "Port $PORT is in use. Is the demo already running? Choose another with PORT=..."; exit 1
fi

# The same OpenWrt release for PCs, with checksum
mkdir -p "$WORK"; cd "$WORK"
base=https://downloads.openwrt.org/releases/$OPENWRT_VERSION/targets/x86/64
tar=openwrt-$OPENWRT_VERSION-x86-64-generic-targz-rootfs.tar.gz
if [ ! -f "$tar.ok" ]; then
	echo "Downloading OpenWrt $OPENWRT_VERSION for PCs (7 MB)"
	sha=$(curl -fsSL --retry 5 "$base/sha256sums" | awk -v f="*$tar" '$2 == f {print $1}')
	[ -n "$sha" ] || { echo "No x86-64 root filesystem found for $OPENWRT_VERSION"; exit 1; }
	curl -fsSL --retry 5 -o "$tar" "$base/$tar"
	echo "$sha  $tar" | sha256sum -c -
	rm -rf pristine; mkdir pristine
	tar xzf "$tar" -C pristine --exclude='./dev/*'
	# usteer's page, installed by OpenWrt's own apk, which checks signatures
	mkdir -p pristine/tmp; cp -L /etc/resolv.conf pristine/tmp/resolv.conf
	: > pristine/dev/null
	sed -i '/kmods/d' pristine/etc/apk/repositories.d/*.list   # not needed here
	# The package server sometimes drops connections, so try a few times
	for try in 1 2 3 4 5; do
		timeout 60 unshare -Urmpf --kill-child sh -c 'mount --bind /dev/null pristine/dev/null
			exec env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin chroot pristine apk add --update-cache --no-scripts luci-app-usteer' && break
		[ $try -lt 5 ] || { echo "Couldn't install luci-app-usteer. Try again later."; exit 1; }
	done
	touch "$tar.ok"
fi

# A fresh system on every start, so changes made in the demo don't stay
rm -rf root; cp -r pristine root
python3 "$ROOT/demo/data.py" "$R" "$PORT" "$@"
sync_theme

cat > "$R/start.sh" <<'S'
#!/bin/sh
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
mount -t proc proc /proc
mkdir -p /var/run/ubus /tmp/lock
printf 'demo\ndemo\n' | passwd root > /dev/null 2>&1
sh /etc/uci-defaults/30_luci-theme-deadsec
ubusd & sleep 1
rpcd & sleep 1
echo "Demo: http://localhost:$1 (user root, password demo). Ctrl+C stops it."
exec uhttpd -f -p "127.0.0.1:$1" -h /www -r Demo -u /ubus -t 60 -T 30 -n 5 -N 20 -x /cgi-bin
S
# Its own user, process and mount namespaces: it can't change this computer, and everything stops with it
exec unshare -Urmpf --kill-child sh -c '
	mount --bind "$1" "$1"
	for d in null zero random urandom tty; do : > "$1/dev/$d"; mount --bind "/dev/$d" "$1/dev/$d"; done
	exec chroot "$1" /bin/sh /start.sh "$2"' sh "$R" "$PORT"
