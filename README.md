# Sodai

Elakar bazar, rikshay bari porjonto. Customer, sellar, rider ar admin, sob ek app e. Made by Tawhid Ahmed.

## Ki diye toiri
- App: React, Vite, TypeScript, Tailwind. Android: Capacitor + nijer ekta service (`NewsService.java`)
- Server: Supabase project `Sodai` (database, login, chobi). Sob niyom database er function e, `supabase/migrations`
- `.env` er key public key, eta app er bhitorei thake. Gopon kichu ei repo te nei.

## Chalano (PowerShell, project folder e)
```
npm install
npm run dev
```
Browser e http://localhost:5173 kholo.

## APK
`dev` branch e push korle GitHub Actions unsigned APK banay ar emulator e test kore. Tarpor release key diye sign korte hoy:
```
zipalign -p 4 app-release-unsigned.apk a.apk
apksigner sign --ks sodai-release.jks --out Sodai.apk a.apk
```
**Eki key na hole purono app er upor update bosbe na.** Notun version e `android/app/build.gradle` er `versionCode` ar `versionName`, ar `package.json` er `version` barao. Tarpor admin panel > নিয়ম > নতুন APK te version number ar link dao.

## Test
- `tests/api.test.mjs`: database er sob niyom (order, commission, ban, security)
- `tests/ui.e2e.py`: 4 jon mile ekta puro order
- `tests/phone.py`: emulator e APK
Test account er number `01900000` diye shuru.

## PIN
Asol password server e PIN + gopon key theke toiri hoy. Tai PIN shudhu `account` function diye try kora jay, ar 6 bar bhul e 15 minute lock.
