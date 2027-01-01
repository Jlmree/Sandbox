#!/bin/bash
# Bouwt nfc-inloggen.deb
set -euo pipefail; cd "$(dirname "$0")"
W=$(mktemp -d); cp -r pc "$W/pc"; find "$W/pc" -type d -exec chmod 755 {} +
find "$W/pc/usr/lib/systemd" "$W/pc/usr/share" "$W/pc/DEBIAN/control" -type f -exec chmod 644 {} +
dpkg-deb --root-owner-group -Zxz --build "$W/pc" nfc-inloggen.deb
