#!/bin/sh
# After installing or upgrading on a running router. In an image, the first boot does this.
[ -z "${IPKG_INSTROOT}" ] || exit 0
s=/etc/uci-defaults/30_luci-theme-deadsec
[ ! -f $s ] || { sh $s; rm -f $s; }
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
/etc/init.d/rpcd reload 2>/dev/null
exit 0
