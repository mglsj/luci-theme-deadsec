#!/bin/bash
# Copies the theme to a new folder, ready to install. Used by pack.sh and demo/demo.sh.
# Usage: bash stage.sh FOLDER
set -euo pipefail
from=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/luci-theme-deadsec
cp -r "$from" "$1"; cd "$1"
find . -type f -exec sed -i 's/\r$//' {} +
# Smaller files: no comments or indentation
sed -i -z 's:/\*[^*]*\*/::g; s/[\n\t ]\+/ /g' www/luci-static/deadsec/style.css
find www -name '*.js' -exec sed -i 's/^\t*//; /^\/\//d; /^$/d' {} +
# The hash in their addresses makes browsers fetch them again only when they change
hash=$(find www -type f | LC_ALL=C sort | xargs cat | sha256sum | cut -c1-8)
sed -i "s/@HASH@/$hash/" usr/share/ucode/luci/template/themes/deadsec/*.ut
find . -type d -exec chmod 755 {} +
find . -type f -exec chmod 644 {} +
chmod 755 etc/uci-defaults/* www/cgi-bin/*
