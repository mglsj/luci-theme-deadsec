#!/bin/sh
# Goes back to another installed theme, if there is one.
[ -z "${IPKG_INSTROOT}" ] || exit 0
uci -q delete luci.themes.DeadSec
uci -q delete luci.deadsec
if [ "$(uci -q get luci.main.mediaurlbase)" = /luci-static/deadsec ]; then
	for t in $(uci -q show luci.themes | sed -n "s/^luci\.themes\.[^=]*='\(.*\)'$/\1/p"); do
		[ -d "/www$t" ] && uci set luci.main.mediaurlbase="$t" && break
	done
fi
uci commit luci
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
/etc/init.d/rpcd reload 2>/dev/null
exit 0
