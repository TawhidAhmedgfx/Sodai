#!/bin/bash
# Installs the signed release build the way a person's phone does, and opens it
set -e
adb shell settings put global hide_error_dialogs 1 # the emulator's own launcher sometimes hangs
mkdir -p phone-out
for f in old new; do
  adb push $f.apk /data/local/tmp/$f.apk >/dev/null
  adb uninstall com.tawhidahmed.sodai >/dev/null 2>&1 || true
  echo "RESULT $f: $(adb shell pm install -i com.google.android.apps.nbu.files /data/local/tmp/$f.apk 2>&1)"
done
adb logcat -c
adb shell am start -W -n com.tawhidahmed.sodai/.MainActivity | grep -E "Status|Total"
sleep 20
adb exec-out screencap -p > phone-out/release-android$1.png
echo "RESULT running: $(adb shell pidof com.tawhidahmed.sodai)"
adb logcat -d > phone-out/log$1.txt
echo "RESULT crashes: $(grep -c 'FATAL EXCEPTION' phone-out/log$1.txt || true)"
