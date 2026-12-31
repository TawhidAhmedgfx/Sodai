#!/bin/bash
# For tests/phone.py: a newer version of the pages, one that does not open, and a newer APK, signed with the debug key of this machine
set -e
D=$(ls ${ANDROID_USER_HOME:-/none}/debug.keystore ~/.android/debug.keystore ~/.config/.android/debug.keystore 2>/dev/null | head -1); [ -n "$D" ]
keytool -importkeystore -srckeystore $D -srcstorepass android -srcalias androiddebugkey -destkeystore /tmp/d.p12 -deststoretype PKCS12 -deststorepass android -noprompt 2>/dev/null
openssl pkcs12 -in /tmp/d.p12 -passin pass:android -nodes -nocerts 2>/dev/null | openssl pkey -out /tmp/debug.pem
rm -rf updates; mkdir -p updates; cp package.json /tmp/package.json; trap 'cp /tmp/package.json package.json' EXIT
cp android/app/build/outputs/apk/user/debug/app-user-debug.apk updates/first.apk
v() { node -e "const f='package.json',p=JSON.parse(fs.readFileSync(f));p.version='$1';p.code=$2;fs.writeFileSync(f,JSON.stringify(p,null,2)+'\n')"; }
SHELL_NOW=$(node -p "require('./package.json').code")
v 2.8.1 801; npx vite build --mode test --outDir /tmp/p801 --emptyOutDir >/dev/null; node tools/release.mjs main /tmp/p801 updates /tmp/debug.pem 801 $SHELL_NOW http://127.0.0.1:8099/f/; mv updates/main.json updates/801.json
rm -rf /tmp/p802; cp -r /tmp/p801 /tmp/p802; echo '<h1>broken</h1>' > /tmp/p802/index.html; v 2.8.2 802; node tools/release.mjs main /tmp/p802 updates /tmp/debug.pem 802 $SHELL_NOW http://127.0.0.1:8099/f/; mv updates/main.json updates/802.json
v 2.9.0 900; bash tools/build-android.sh user debug test; cp android/app/build/outputs/apk/user/debug/app-user-debug.apk updates/new.apk
