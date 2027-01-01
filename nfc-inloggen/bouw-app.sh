#!/bin/bash
# Bouwt nfc-inloggen.apk zonder Gradle. Nodig (Ubuntu): aapt apksigner zipalign dalvik-exchange libandroid-23-java zip
# Gebruik: ./bouw.sh <versienummer> <sleutel.p12> <uitvoer.apk>
# Het wachtwoord staat in <sleutel.p12>.pass. Zet die twee nooit in deze repo.
set -euo pipefail
NR=$1; KS=$(realpath "$2"); UIT=$(realpath -m "$3"); cd "$(dirname "$0")/app"
PF=$(dpkg -L libandroid-23-java | grep 'android.jar$' | head -1); FW=$(find /usr/lib/android-sdk /usr/share/java /usr/lib/android* -name 'android.jar' 2>/dev/null | head -1)
W=$(mktemp -d); mkdir "$W/kl"
aapt package -f -F "$W/a.apk" -I "${FW:-$PF}" -M AndroidManifest.xml -S res --min-sdk-version 26 --target-sdk-version 34 --version-code "$NR" --version-name "1.$NR"
javac -nowarn --release 8 -classpath "$PF" -d "$W/kl" java/nl/jlmree/nfcinloggen/*.java
dalvik-exchange --dex --min-sdk-version=26 --output="$W/classes.dex" "$W/kl"
(cd "$W" && zip -q a.apk classes.dex)
zipalign -f 4 "$W/a.apk" "$W/b.apk"
apksigner sign --min-sdk-version 26 --ks "$KS" --ks-pass "file:$KS.pass" --out "$UIT" "$W/b.apk"
apksigner verify --verbose --min-sdk-version 26 "$UIT" | head -4
aapt dump badging "$UIT"
