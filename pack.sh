#!/bin/bash
# Packs the theme into packages/ of an OpenWrt Image Builder, where it looks for extra packages.
# Usage, inside an unpacked Image Builder: bash PATH/TO/pack.sh
# Used by build.sh, and by image builds that include the theme.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
. "$HERE/config.env"
p=luci-theme-deadsec apk=staging_dir/host/bin/apk
[ -x $apk ] || { echo "Run this inside an unpacked OpenWrt Image Builder"; exit 1; }
rm -rf theme theme-scripts; bash "$HERE/stage.sh" theme
mkdir theme-scripts
for s in post-install post-deinstall; do sed 's/\r$//' "$HERE/package/$s.sh" > theme-scripts/$s; done
# unshare: the package records file owners, which must be root and not whoever builds it
unshare -Ur $apk mkpkg --info name:$p --info version:$THEME_VERSION --info arch:noarch \
	--info description:'DeadSec, a dark theme and dashboard for LuCI' --info depends:luci-base \
	--script post-install:theme-scripts/post-install --script post-upgrade:theme-scripts/post-install \
	--script post-deinstall:theme-scripts/post-deinstall \
	--files theme --output packages/$p-$THEME_VERSION.apk
[ "$($apk adbdump packages/$p-$THEME_VERSION.apk | sed -n 's/^ *\(user\|group\): //p' | sort -u)" = root ] ||
	{ echo 'CHECK FAILED: theme files not owned by root'; exit 1; }
