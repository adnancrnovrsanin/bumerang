# Spike: kamera, QR i fotografije (2026-12-09)

Pitanje: da li S5 (sken QR-a opreme i mesta, 1–3 fotografije, galerija za M16, kompresija u JPEG < 5 MB, upload u Convex storage sa proverom metapodataka) radi u Expo Go na SDK 58, ili treba development build.

## Preporuka

S5 se radi u **Expo Go**, bez development builda. Sva tri paketa su "Included in Expo Go" u v58 dokumentaciji i sve je provereno na iPhone-u (iOS 26, Expo Go). Development build ostaje za S9 (push), sa putanjom opisanom ispod.

## Paketi (instalirani sa `bunx expo install`, SDK 58)

- `expo-camera ~58.0.14`: `CameraView` sa `barcodeScannerSettings={{ barcodeTypes: ['qr'] }}` i `onBarcodeScanned`, `useCameraPermissions()`, `ref.takePictureAsync()`.
- `expo-image-picker ~58.0.10`: `launchCameraAsync` i `launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 3 })`; asset ima `uri`, `width`, `height`, `fileSize`, `mimeType`. `MediaTypeOptions` je deprecated.
- `expo-image-manipulator ~58.0.16`: novi API `ImageManipulator.manipulate(uri, { maxWidth, maxHeight }).renderAsync()` pa `saveAsync({ compress, format: SaveFormat.JPEG })`. `manipulateAsync` je deprecated.
- Config pluginovi u `app.json` (`expo-camera` sa `cameraPermission`, `microphonePermission: false`, `recordAudioAndroid: false`; `expo-image-picker` sa `photosPermission`, `cameraPermission`, `microphonePermission: false`). Expo Go ih ignoriše i prikazuje svoje tekstove dozvola; važe tek u development buildu, ali ih dodati već u S5 da build u S9 nema iznenađenja.

## Rezultati sa uređaja (iPhone, Expo Go, dev deployment)

| Izvor | Original | Posle kompresije (max 1600 px, JPEG 0,7) | Kompresija | Server (`_storage`) | Upload |
|---|---|---|---|---|---|
| `CameraView.takePictureAsync` | 3024x3318, 6544 KB | 1458x1600, 349 KB | 162 ms | image/jpeg 349 KB | 1361 ms |
| `launchCameraAsync` | 3024x4032, 5856 KB | 1200x1600, 347 KB | 164 ms | image/jpeg 347 KB | 704 ms |
| galerija | 3024x4032, 2679 KB | 1200x1600, 478 KB | 39 ms | image/jpeg 478 KB | 1747 ms |

- QR: `bumerang:eq:seed000000000001` → oprema, `bumerang:place:etf-lab-1` → mesto, `bumerang:eq:nepostoji` → nepoznat; razrešeno preko `by_qrCode` indeksa. Ref brava (`scanLock`) je dovoljna da `onBarcodeScanned` okine jednom po skenu.
- Originalne fotografije (2,6–6,5 MB) su blizu ili preko ograničenja od 5 MB, pa je kompresija na klijentu obavezna, ne opcionalna. Posle nje ~350–480 KB, 10x ispod granice; server ipak proverava tip i veličinu (`ctx.db.system.get("_storage", id)`), kao `validatePhotoStorage`.
- `CameraView` fotografija prati odnos stranica prikaza (3024x3318 u kvadratnijem kontejneru), dok sistemska kamera daje pun 3:4 kadar.
- Upload: `fetch(uri).blob()` pa `POST` na `rentals.generatePhotoUploadUrl` sa `Content-Type: image/jpeg`, odgovor `{ storageId }`. Radi u Expo Go bez `expo-file-system`.
- iOS 26: stack ekran sa `ScrollView` mora imati `contentInsetAdjustmentBehavior="automatic"`, inače header prekriva sadržaj (isto kao ostali ekrani).

## Odluke preuzete u S5

- QR payload format je već u šemi i seed-u: `bumerang:eq:<random>` i `bumerang:place:<code>`, oba sa `by_qrCode` indeksom.
- Kompresija: max 1600 px po dužoj strani (`maxWidth`/`maxHeight` pri dekodiranju), JPEG 0,7.
- Za M12 (1–3 fotografije pri vraćanju) u S5 je izabrana sistemska kamera (`launchCameraAsync`, bez galerije), a za M16 (prijava problema) i kamera (`launchCameraAsync`) i galerija (`launchImageLibraryAsync`), obe kroz zajednički hook `usePhotoCapture`.
- Upload ide kroz korisnički `rentals.generatePhotoUploadUrl` (`requireUser`) i validaciju metapodataka (`validatePhotoStorage` u `lib/uploads.ts`) u mutaciji koja završava akciju (pretp. 47).

## Development build za S9 (push)

Expo Go ostaje dovoljan dok ne zatreba push. Za tvoj iPhone, sa MacBook-om i plaćenim Apple Developer nalogom, oba puta su otvorena:

- **Lokalno na Mac-u:** `bunx expo install expo-dev-client`, pa `npx expo run:ios --device` (Xcode, telefon u Developer Mode). Najbrži ciklus.
- **EAS (sa bilo koje mašine):** `bunx eas-cli build --profile development --platform ios`; telefon se registruje za ad hoc profil (`eas device:create`), instalacija preko QR-a sa expo.dev.
- Posle toga `bun run dev:mobile` cilja dev build umesto Expo Go. Novi build treba samo kad se doda nativni paket ili promeni `app.json`.
- Šta tačno Expo Go na SDK 58 ne može za push nije potvrđeno u ovom spike-u; proveriti na početku S9.

Spike kod (grana `spike/camera-qr`, `apps/mobile/src/app/(app)/spike-kamera.tsx`, `packages/backend/convex/spike.ts`) je bačen; nije komitovan ni spojen.
