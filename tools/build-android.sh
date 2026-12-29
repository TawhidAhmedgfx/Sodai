#!/bin/bash
# Usage: tools/build-android.sh user|admin release|debug [test]     The APK lands in android/app/build/outputs/apk/
set -e
W=$1; T=$2; M=$([ "$W" = admin ] && echo admin || echo production); [ "$3" = test ] && M=$([ "$W" = admin ] && echo admin-test || echo test)
npx tsc --noEmit && npx vite build --mode $M --outDir dist --emptyOutDir
npx cap sync android
if [ "$W" = admin ]; then sed -i 's/#059669/#7c3aed/; s/com.tawhidahmed.sodai"/com.tawhidahmed.sodai.admin"/; s/"appName": *"Sodai"/"appName": "Sodai Admin"/' android/app/src/main/assets/capacitor.config.json; fi
cd android && chmod +x gradlew && ./gradlew assemble${W^}${T^} --console=plain -q && ls -la app/build/outputs/apk/$W/$T/
