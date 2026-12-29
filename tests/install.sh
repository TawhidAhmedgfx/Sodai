#!/bin/bash
# Installs the two signed release builds the way a person's phone does, side by side, and opens them. Reads only.
set -e
adb shell settings put global hide_error_dialogs 1 # the emulator's own launcher sometimes hangs
mkdir -p phone-out; API=$1
for x in "Sodai com.tawhidahmed.sodai" "Sodai-Admin com.tawhidahmed.sodai.admin"; do set -- $x
  adb push $1.apk /data/local/tmp/$1.apk >/dev/null
  echo "RESULT $1: $(adb shell pm install -i com.google.android.apps.nbu.files /data/local/tmp/$1.apk 2>&1)"
  adb logcat -c; adb shell am start -W -n $2/com.tawhidahmed.sodai.MainActivity | grep -E "Status|Total"; sleep 20
  adb exec-out screencap -p > phone-out/release-$1-$API.png
  echo "RESULT $1 running: $(adb shell pidof $2)"; adb logcat -d > phone-out/log-$1-$API.txt
  echo "RESULT $1 crashes: $(grep -c 'FATAL EXCEPTION' phone-out/log-$1-$API.txt || true)"
done
