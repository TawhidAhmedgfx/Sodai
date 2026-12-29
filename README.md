# Sodai

Bera Upazila (Pabna) er elakar bazar, rikshay bari porjonto. Made by Tawhid Ahmed.

## Ki ki ache (sob ek source theke)
| Build | Kar jonno | Command | Kothay |
|---|---|---|---|
| Sodai.apk | customer, dokan, rider | `bash tools/build-android.sh user release` | `D:\sodai\builds\android\` |
| Sodai-Admin.apk | admin, phone | `bash tools/build-android.sh admin release` | `D:\sodai\builds\android\` |
| Sodai-Admin-Setup.exe | admin, PC | `npx vite build --mode admin --outDir desktop/app`, tarpor `desktop` e `npm install; npm run dist` | `D:\sodai\builds\windows\` |
| Website | customer, browser | `npm run build:web` | `D:\sodai\website\` |

`dev` branch e push korle GitHub Actions nije theke sob banay ar test kore. `main` branch dhora hoy na.

## Folder
- `src/pages`: Customer, Seller, Rider, OrderPage, Chat, `admin/` (shudhu admin build e thake)
- `src/ui`: fare (bhara), pay (taka), guide (shekhano), update (notun version), place (gram ar map pin), art (map)
- `src/lib`: api, app (login ar khobor), route (rasta), voice, sheet (Excel), native (Android)
- `shared/`: gram-bazar er list ar khojar niyom. `supabase/`: database ar login function. `desktop/`: Windows app. `android/`: phone app

## Chalano (PowerShell, `source` folder e)
```
npm install
npm run dev          # customer, dokan, rider
npm run dev:admin    # admin
```
Dhyan dao: eta asol database e jure jay.

## Notun version
1. `package.json` e `version` ar `code` barao (`code` protibar +1). `desktop/package.json` eo `version`.
2. Push koro, build hole APK sign koro. **Ager key tai lagbe**, na hole purono app er upor bosbe na.
3. Admin app > অ্যাপের ভার্সন e APK tule dao. Sobai app e khobor pabe. "জরুরি" dile purono app bondho hoy, kintu cholman order shesh korte dey.

## Asol naam ar app er lekha
| Code e | App e |
|---|---|
| Live order queue (`rider_queue`) | টি অর্ডার রাইডার খুঁজছে |
| Broadcast call (`call_riders`) | কাছের রাইডার ডাকুন |
| Fare negotiation (`propose_fare`, `answer_fare`) | ভাড়া ঠিক করুন |
| Handover (`tick_handover`) | দোকানে পৌঁছেছি / দিয়ে দিয়েছি |
| Manual payment (`submit_payment`, `decide_payment`) | এখনই অনলাইনে দিন / টাকা পেয়েছি |
| Master Directory (`admin_directory`) | সবার তালিকা |
| Releases (`admin_publish`) | অ্যাপের ভার্সন |

## Test
- `bash tools/test-api.sh`: database er sob niyom. `bash tools/test-ui.sh`: tinta build er puro byabohar. Duitai nijer private server e chole (`npx supabase start`), asol database e na.
- `tests/phone.py`: Android emulator e. `node tests/geo.test.mjs`, `node tests/route.test.mjs`.

## Ja ei folder e nei
APK sign korar key ar password, database er password. Egulo kokhono ekhane ba GitHub e rekho na. `.env` er key ta public key, app er bhitorei thake.

## Baire theke ja lage
- **Map:** OpenStreetMap, free. **Rasta:** OSRM er free public server, halka byabohar er jonno. Order barle nijer server er thikana `VITE_ROUTE_URL` e dao. Server na paile map e kata kata line dekhay ar "আনুমানিক" lekhe.
- **bKash/Nagad:** kono gateway nei. Taka sorasori dokaner number e jay, dokan TrxID miliye nishchit kore.
- **Notification:** Firebase nei. Kaj cholakalin app er nijer service 15 second por por khobor ney.
