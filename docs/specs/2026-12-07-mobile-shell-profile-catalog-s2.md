# Mobilna aplikacija: navigacioni okvir, profil i lozinka (M4, M5), katalog i detalji opreme (S2: M6, M7)

Datum: 2026-12-07
Status: implementirano (spojeno na `master` zaključno sa `976da8c`)

## Problem

Mobilna aplikacija Bumerang pre ove isporuke podržavala je samo registraciju (M1), prijavu (M2 sa Expo šablonskim početnim ekranom) i odjavu (M3) nad praznim ekranom profila. Korisnik nije imao pun navigacioni okvir sa pet sekcija, nije mogao da izmeni lične podatke ili promeni lozinku, nije mogao da pregleda katalog dostupne opreme niti da pretražuje opremu slobodnu u željenom terminu, i nije imao uvid u detalje primerka i kalendar zauzetosti po satima. Pored toga, postojeći ekrani prijave i registracije koristili su formalno obraćanje i nisu imali klijentsku zaštitu od slanja mutacija bez veze sa serverom (pretp. 47).

## Rešenje

Isporučen je kompletan navigacioni okvir mobilne aplikacije (5 donjih tabova sa korenskim stek navigatorom iznad tabova), mobilni offline gate za mutacije, sinhronizacija beogradskog vremena po danu i satu, čišćenje Expo šablonskog koda i usklađivanje M1/M2 na neformalno obraćanje ("ti").

Korisnik posle prijave odmah ulazi u Katalog opreme (M6), gde pretražuje opremu po nazivu, filtrira po tipu (svih 6 tipova) i otvara `formSheet` filter `"Slobodno u terminu"` za izbor radnog dana i raspona sati. Izborom primerka otvara Detalje opreme i kalendar (M7) sa fotografijom, tipom, cenom po satu, opisom, eventualnim upozorenjem o prekoračenju kod drugog korisnika, biračem od 31 dana (traka dana + brzi skok kroz mesečni kalendar) i mrežom od 12 satnih termina (08–20) bez prikaza imena drugih korisnika. Na tabu Profil korisnik menja ime, prezime, telefon i fakultetski email (M4), otvara poseban ekran za promenu lozinke (M5) i odjavljuje se (M3). Na backend-u su dodati čist domenski modul za dostupnost termina, odvojeni korisnički upiti za katalog i detalj bez N+1 čitanja, i deterministički seed primeri iznajmljivanja za trenutnu proveru zauzetosti i prekoračenja uživo.

## Korisničke priče

1. Kao korisnik, posle prijave odmah otvaram Katalog opreme bez Expo šablonskog ekrana, sa donjom navigacijom od pet tabova: Katalog, Rezervacije, Aktivno, Obaveštenja i Profil.
2. Kao korisnik, na tabovima Rezervacije, Aktivno i Obaveštenja vidim jasno prazno stanje koje obaveštava da te funkcionalnosti stižu u narednim fazama, sa prečicom za povratak na Katalog.
3. Kao korisnik, aplikacija automatski prati svetlu i tamnu temu uređaja kroz semantičke HeroUI Native tokene.
4. Kao korisnik, kada izgubim vezu sa serverom odmah vidim stalni baner upozorenja, a svaka mutacija se blokira na uređaju uz poruku `"Nema veze sa serverom. Akcija nije izvršena."` bez gubitka unetih podataka.
5. Kao korisnik, na ekranima prijave i registracije vidim dosledno neformalno obraćanje ("ti") i istu zaštitu od rada bez veze sa serverom.
6. Kao korisnik, na tabu Profil vidim svoje inicijale, puno ime i prezime i nepromenljivo korisničko ime (`korisničko ime se ne menja`).
7. Kao korisnik, na tabu Profil menjam ime, prezime, kontakt telefon i fakultetski email i potvrđujem čuvanje dugmetom `"Sačuvaj izmene"`, nakon čega dobijam Toast potvrdu da su podaci sačuvani.
8. Kao korisnik, ako na Profilu unesem prazno ime ili prezime, neispravan telefon, email van fakultetskih domena (`etf.bg.ac.rs` ili `student.etf.bg.ac.rs`) ili email koji već koristi drugi nalog, vidim grešku kod tog polja i izmene se ne čuvaju dok unos ne ispravim.
9. Kao korisnik, iz Profila otvaram poseban ekran `"Promena lozinke"` bez donje tab trake, unosim trenutnu lozinku, novu lozinku od najmanje 8 znakova i njenu potvrdu, i vidim napomenu da nova lozinka važi od sledeće prijave.
10. Kao korisnik, posle uspešne promene lozinke aplikacija me vraća na Profil i prikazuje Toast potvrdu, dok trenutna sesija ostaje aktivna.
11. Kao korisnik, ako pogrešim trenutnu lozinku, unesem prekratku ili prečestu novu lozinku ili se potvrda ne poklapa, dobijam poruku kod odgovarajućeg polja, a stara lozinka ostaje na snazi.
12. Kao korisnik, sa Profila se odjavljujem dugmetom `"Odjavi se"`, sesija se prekida, lokalni filter kataloga se resetuje i otvara se prijava.
13. Kao korisnik, u Katalogu vidim isključivo opremu sa statusom `Dostupna`, u mreži od dve kolone sa fotografijom, nazivom, cenom po satu i oznakom `"U prekoračenju"` samo kada primerak trenutno kasni kod drugog korisnika.
14. Kao korisnik, u Katalogu pretražujem opremu po delu naziva i filtriram po tipu preko trake čipova (`Sve`, `Kamera`, `Mikrofon`, `Laptop`, `Projektor`, `Stativ`, `Ostalo`).
15. Kao korisnik, otvaram filter `"Slobodno u terminu"` u `formSheet` prozoru gde biram radni dan (do 30 dana unapred), početni i krajnji sat (08:00–20:00), pa Katalog prikazuje samo opremu slobodnu u celom tom terminu, kombinovano sa pretragom i tipom.
16. Kao korisnik, kada zadam neispravan termin u filteru (subota ili nedelja, kraj koji nije posle početka, početak u prošlosti ili dan dalje od 30 dana), vidim jasnu poruku kod polja šta nije u redu i filter se ne primenjuje.
17. Kao korisnik, kada je filter po terminu aktivan, vidim stalnu oznaku aktivnog termina u Katalogu sa mogućnošću izmene ili poništavanja, a kada nijedan primerak ne odgovara uslovima vidim prazno stanje sa dugmetom za poništavanje filtera.
18. Kao korisnik, kada iz Kataloga izaberem opremu dok je aktivan filter po terminu, otvaraju se Detalji opreme sa unapred izabranim tim danom i vizuelno istaknutim satima iz filtera (spremno za direktan prelaz u rezervaciju u S3).
19. Kao korisnik, na Detaljima opreme vidim fotografiju, naziv u zaglavlju, tip opreme, cenu po satu, opis i bez imena drugih korisnika upozorenje ako je primerak trenutno u prekoračenju kod drugog korisnika.
20. Kao korisnik, na Detaljima opreme biram bilo koji dan od danas do 30 dana unapred preko horizontalne trake dana ili dugmeta za mesečni kalendar; podrazumevano se otvara današnji dan ako je radni pre 19:00, inače prvi naredni radni dan.
21. Kao korisnik, za radni dan na Detaljima vidim svih 12 satnih termina (08–09 do 19–20) jasno označenih kao `slobodno`, `zauzeto` ili `prošao` (za današnje već započete sate), uz napomenu `"Ko je rezervisao se ne prikazuje."`.
22. Kao korisnik, kada u biraču izaberem subotu ili nedelju, umesto satnih termina vidim poruku da je neradni dan.
23. Kao korisnik, kada administrator u veb aplikaciji doda novu opremu, izmeni podatke ili povuče primerak na održavanje/isključenje, promene se bez osvežavanja pojavljuju u Katalogu i na Detaljima (povučen primerak prelazi u jasno stanje nedostupnosti umesto greške).

## Arhitektura

Arhitektura prati duboke module sa jasnim šavovima i odvojenim adapterima po ulozi, nastavljajući obrazac iz S0/S1 i proširujući ga za mobilnu aplikaciju.

### Moduli, šavovi i adapteri

1. **Čisti domenski moduli `time` i `availability` (`packages/backend/convex/lib/`, bez Convex importa, ES2017 kompatibilni):**
   - `time.ts` proširen je sa `belgradeHourStart(utcMs)` (zaokruživanje na pun UTC sat `Math.floor(utcMs / 3_600_000) * 3_600_000`, čime se razlikuju ponovljeni jesenji `02:xx` CEST i CET sati), `nextWorkingDayStart`, `previousWorkingDayStart`, `formatIsoBelgradeDate` i `parseIsoBelgradeDayStart` (sa proverom kalendarskog round-tripa koja odbija npr. `"2026-02-30"`).
   - `availability.ts` objedinjuje: `isBelgradeDayStartInHorizon`, `buildHorizonDays` (31 kalendarski dan), `defaultSelectedDayStartMs`, `defaultTermFilter`, `validateTermFilter`, `buildDaySlots` (12 satnih termina za 6 stanja iznajmljivanja, rano vraćanje, prošle sate i vikend), `isEquipmentFreeForTerm`, `isActiveRentalOverdue` i `parseDetailTermParams`.
   - Sva pravila radnih dana, 30-dnevnog horizonta, već započetih današnjih sati, ranog vraćanja (pretp. 15) i prekoračenja žive na jednom mestu i dele se između backend-a i mobilnog klijenta.

2. **Korisnički Convex adapter `catalog` (`packages/backend/convex/catalog.ts`, odvojen od administratorskog `equipment`):**
   - Oba javna upita (`catalog.list` i `catalog.getDetail`) počinju proverom `requireUser(ctx)` (odbijaju neprijavljene sa `UNAUTHENTICATED` i ulogu `admin` sa `FORBIDDEN`).
   - Nijedan upit ne poziva `Date.now()` (ADR 0001 dopunjen za `currentHourStartMs`): klijent prosleđuje `todayStartMs` i `currentHourStartMs`.
   - `catalog.list` radi bez `.filter()` i bez N+1 čitanja: čita do 200 dostupnih primeraka preko `search_name` / `by_type_and_status` / `by_status`, jednom čita aktivna iznajmljivanja preko `by_state_and_reservedEnd` (`.take(500)`) i, kada je zadat termin, jednom čita iznajmljivanja za taj dan preko `by_reservedStart` (`.take(500)`).
   - `catalog.getDetail` normalizuje ID preko `ctx.db.normalizeId`, čita primerak, aktivno iznajmljivanje (`by_equipment_and_state`) i za radni dan iznajmljivanja tog dana (`by_equipment_and_reservedStart`, `.take(50)`), bez čitanja i bez vraćanja podataka drugih korisnika (pretp. 3).
   - Oznaka `isOverdueWithOtherUser` proverava `rental.userId !== user._id && isActiveRentalOverdue(...)`, pa korisnik za sopstveno aktivno prekoračenje ne dobija upozorenje da je oprema kod drugog korisnika.

3. **Seed proširenje (`packages/backend/convex/seed.ts`):**
   - Idempotentni `seedDev` proširen je korakom `seedRentalItem` (provera preko `by_referenceNumber`) i internim upitom `lookupSeedEquipmentAndUsers` za 4 deterministička iznajmljivanja sa fiksnim Model 97 pozivima na broj (`formatReferenceNumber(2026, 9001..9004)`, `number: 9001..9004`). `resetDevData` briše `rentals` u ograničenim serijama pre ponovnog zasejavanja (`reset: true`).

4. **Mobilni aplikacioni okvir (`apps/mobile`, HeroUI Native 1.1 + HeroUI Native Pro 1.1 + Expo Router 58):**
   - **Navigacioni šav:** Korenski autentifikovani `Stack` (`apps/mobile/src/app/(app)/_layout.tsx`, `unstable_settings = { anchor: '(tabs)' }`) obuhvata grupu `(tabs)` sa 5 tabova (`Katalog`, `Rezervacije`, `Aktivno`, `Obaveštenja`, `Profil`) i tri ekrana iznad tab trake: `oprema/[id]`, modalni `formSheet` `filter-termina` i `lozinka`. Nativne platforme koriste `NativeTabs` sa `expo-symbols`, a web koristi HeroUI-tokenizovanu 5-tab traku bez Expo starter koda (uklonjeno 15 Expo starter fajlova).
   - **Stanje filtera (`CatalogFilterProvider`):** Memorijski kontekst na nivou `(app)` okvira koji spaja Katalog i `filter-termina`, a resetuje se pri odjavi.
   - **Klijentski offline gate (`apps/mobile/src/lib/connection-gate.ts` + `OfflineBanner`):** Prati Convex WebSocket stanje (i `navigator.onLine` pod `Platform.OS === 'web'` zaštitom), prikazuje globalni `OfflineBanner` iznad root `Stack`-a i obavija sve mobilne mutacije kroz `useGuardedMutation` (ADR 0003), dok prijava proverava `isClientConnected(convex)` pre poziva `signIn`.
   - **Beogradski sat (`apps/mobile/src/lib/belgrade-clock.ts`):** Vraća `{ todayStartMs, currentHourStartMs }`, zakazuje osvežavanje na sledeći pun sat u Beogradu i sinhronizuje se na `AppState` `'active'` i web `visibilitychange`.
   - **Kalendarski adapter (`apps/mobile/src/lib/belgrade-date.ts`):** Konverzija između `dayStartMs` i `@internationalized/date` `CalendarDate` isključivo preko `time.ts`, bez lokalne vremenske zone uređaja.

### Tok podataka i obrada grešaka

- **Reaktivno čitanje:** Katalog i Detalji koriste žive Convex `useQuery` pretplate parametrizovane sa `{ todayStartMs, currentHourStartMs }`, pa se svaka promena opreme iz veb admin aplikacije ili prelazak sata odmah odražava bez ručnog osvežavanja (pretp. 45).
- **Mutacije i validacija:** Sve forme (M1, M4, M5 i filter termina) validiraju unos klijentski preko deljenih pravila iz backend `lib` modula, a mutacije idu kroz `useGuardedMutation`. Poljne greške sa servera (`{ status: "error", errors }`) mapiraju se na konkretna polja sa fokusom na prvo neispravno polje; `OfflineMutationError` i `ConvexError` greške prikazuju se u inline `Alert status="danger"` baneru uz čuvanje unetih vrednosti.
- **Otpornost ruta:** Ruta `oprema/[id]` izvozi `ErrorBoundary({ error, retry })` i obrađuje sva stanja upita (`loading`, `not_found`, `unavailable`, `invalid_day`, `ok`), dok `PasswordForm` i `TermFilterForm` čuvaju `router.back()` sa `router.canGoBack()` fallback-om.
- **Jezik i ton:** Sav korisnički tekst, validacione poruke, prazna stanja i Toast potvrde su na srpskom jeziku latinicom, neformalnim obraćanjem ("ti"), po rečniku iz `CONTEXT.md`.

## Implementacione odluke (kako je izgrađeno)

### Stek, komponente i bundler

- **Stek:** `heroui-native ^1.1.1`, `heroui-native-pro ^1.1.0`, `@internationalized/date ^3.12.0` (čist JS, sinhronizovan u `bun.lock`), React Native `0.88.1` / Expo SDK `~58.1.1`, `expo-router ~58.0.34`, `react-hook-form ^7.92.0`, `zod ^4.6.7`, `expo-image`, `expo-symbols`, Uniwind `^1.14.0`. Bez novih nativnih modula (puna kompatibilnost sa Expo Go do S5).
- **Uniwind skeniranje:** `apps/mobile/src/global.css` dodaje `@source "../../../node_modules/heroui-native-pro/lib";` kako bi klase Pro komponenti bile uključene.
- **Metro i Expo Web kompatibilnost:** `apps/mobile/metro.config.js` usmerava `tailwind-variants` na verziju iz `apps/mobile` (`3.3.1`) za hoisted `heroui-native-pro` i na web platformi usmerava `Platform` na `apps/mobile/src/lib/web-platform-shim.ts` (čuva `Platform.constants` za `heroui-native` `ScrollShadow` na Expo Web/SSR bez ikakvog uticaja na iOS/Android/Expo Go).
- **HeroUI Native / Pro komponente:** `Alert`, `Avatar`, `Button`, `Card` (`Card.Body`), `Chip`, `CloseButton`, `Description`, `Dialog`, `FieldError`, `Input`, `InputGroup`, `Label`, `ListGroup`, `PressableFeedback`, `SearchField`, `Select` (`presentation="dialog"`), `Separator`, `Skeleton`, `SkeletonGroup`, `Spinner`, `TextField`, `Typography`, `useToast` (`heroui-native`), te `Calendar`, `DatePicker` (`presentation="dialog"`) i `EmptyState` (`heroui-native-pro`).

### Ugovori domena i backend upita

- **Tipovi u `availability.ts`:** `TermFilterInput`, `TermValidationField`, `TermValidationError`, `DaySlotState` (`"free" | "busy" | "passed"`), `DaySlot` (`"08–09"` .. `"19–20"`), `HorizonDay`, `ActiveRentalOverdueInput`.
- **Pravila validacije termina (`validateTermFilter`):**
  - `day`: beogradska ponoć u `[todayStartMs, addCalendarDays(todayStartMs, 30)]` (inače `"Dan mora biti od danas do najviše 30 dana unapred."`) i radni dan ponedeljak–petak (inače `"Subota i nedelja su neradni dani. Izaberi radni dan."`).
  - `startHour`: ceo broj `8..19` (inače `"Početni sat mora biti ceo sat između 08:00 i 19:00."`); samo kada je dan validan radni dan u horizontu (`dayValid`), `slotToMs(date, startHour)` mora biti strogo veći od `currentHourStartMs` (inače `"Početak termina mora biti u budućnosti."`).
  - `endHour`: ceo broj `9..20` (inače `"Krajnji sat mora biti ceo sat između 09:00 i 20:00."`) i, kada je `startHour` u opsegu, strogo veći od `startHour` (inače `"Krajnji sat mora biti posle početnog sata."`).
- **`catalog.list`:** ulaz `{ search?, type?, term?, todayStartMs, currentHourStartMs }`, izlaz `{ status: "ok", items }` ili `{ status: "invalid_term", errors }`. Bez pretrage sortira primerke po nazivu (`localeCompare(..., "sr-Latn-RS")`). Primerak u prekoračenju ostaje vidljiv kao slobodan ako nema preklapajućeg termina, sa `isOverdueWithOtherUser: true` (osim kada je prekoračenje sopstveno).
- **`catalog.getDetail`:** ulaz `{ equipmentId, dayStartMs, todayStartMs, currentHourStartMs }`, izlaz `not_found` | `unavailable` | `invalid_day` | `ok` (`equipment`, `dayStartMs`, `isWorkingDay`, `slots`, `isOverdueWithOtherUser`).
- **ADR 0001 (`docs/adr/0001-pure-domain-modules-and-client-passed-belgrade-midnight.md`):** dopunjen za `availability.ts` i `currentHourStartMs`.

### Početni skup podataka (`seedDev`)

`seedDev` vraća `{ adminCreated, usersCreated, equipmentCreated, pickupPointCreated, rentalsCreated }` i idempotentno dodaje 4 relativna iznajmljivanja:
1. `reserved` (`9001`): `Sony Alpha A7 IV`, `marko_p`, naredni radni dan `10:00–13:00`.
2. `reserved` (`9002`): `Sony Alpha A7 IV`, `ivana_i`, naredni radni dan `15:00–17:00`.
3. `completed` rano vraćanje (`9003`): `Canon EOS R6 Mark II`, `jelena_j`, danas `08:00–12:00` sa `actualEnd = 09:00` (ako je radni dan posle 09:00) ili prethodni radni dan `09:00–12:00` sa `actualEnd = 10:00`, `amount` preko `calculateRentalAmount`, `paymentStatus: "unpaid"`.
4. `active` prekoračenje (`9004`): `Rode Wireless Pro`, `ivana_i`, prethodni radni dan `10:00–14:00`, `actualStart = 10:00`, `overdueSince = reservedEnd`.

### Forme (M1, M2, M4, M5, M6 filter)

- **`FormTextField` (`apps/mobile/src/components/form/form-text-field.tsx`):** koristi `useId()` za stabilnu `aria-labelledby` / `aria-describedby` / `aria-invalid` vezu i `accessibilityHint={hintText ?? inputProps.accessibilityHint}`.
- **M1 Registracija i M2 Prijava:** sav tekst usklađen na neformalno "ti"; `registracija.tsx` koristi `useGuardedMutation(api.users.register)`, a `prijava.tsx` proverava `isClientConnected(convex)` pre poziva `signIn`.
- **M4 Izmena profila (`profil.tsx`, `profile-form.tsx`):** `Avatar` sa inicijalima, puno ime i nepromenljivo `{viewer.username} · korisničko ime se ne menja`, RHF `mode: "onTouched"` / `reValidateMode: "onChange"` sa `values` i `keepDirtyValues: true`, 4 polja (`firstName`, `lastName`, `phone`, `email`), Toast `"Podaci profila su sačuvani."`, `ListGroup` stavka `"Promena lozinke"` (bez `"Istorija i plaćanja"`), i `"Odjavi se"` koje resetuje `CatalogFilterProvider` pre `signOut()`.
- **M5 Promena lozinke (`lozinka.tsx`, `password-form.tsx`):** napomena `"Nova lozinka važi od sledeće prijave."`, 3 `FormTextField isPassword` polja (`currentPassword`, `newPassword`, `confirmPassword`), čuvanje aktivne sesije, Toast potvrda i povratak na Profil.
- **M6 Filter `"Slobodno u terminu"` (`filter-termina.tsx`, `term-filter-form.tsx`):** `formSheet` sa zaglavljem i `CloseButton` u sadržaju, `DatePicker` + `DatePicker.Calendar` (`presentation="dialog"`, `locale="sr-Latn-RS"`, `firstDayOfWeek="mon"`, bez blokiranja vikenda/van-horizonta da bi `validateTermFilter` prikazao poruku greške), `Select` dijalozi za `startHour` i `endHour` sa `isSwipeable={false}`, ograničenim `ScrollView`-om i stalnom ivicom `border-[1.5px]` (`border-danger` pri grešci, `border-transparent` kada je validno, pošto `heroui-native` podrazumeva `--field-border-width: 0px`), plus RHF `rules.deps` (`dayStartMs -> ['startHour', 'endHour']`, `startHour -> ['endHour']`) za trenutnu među-poljnu revalidaciju posle prve potvrde.

### Katalog (M6) i Detalji opreme (M7)

- **Katalog (`catalog-screen.tsx`):** jedan `FlatList numColumns={2}` sa `ListHeaderComponent={headerElement}` kao React elementom (tastatura se ne zatvara pri kucanju), 250 ms debounced `SearchField`, 7 čipova tipa, traka aktivnog termina sa `flex-wrap` i `numberOfLines={2}` za uske ekrane, upozorenje `<Alert status="warning">` za zastareli termin kada sat istekne (`status === "invalid_term"`), `SkeletonGroup` (6 kartica), prazna stanja sa/bez filtera, uniformne kartice sa `Card.Body`, `<amount> din/h` cenom, uslovnim `OverdueChip`-om i nevidljivim `flex-1` odstojnikom kod neparnog broja stavki. Klik prosleđuje `{ id, day, startHour, endHour }` kada je aktivan validan termin.
- **Detalji opreme (`oprema/[id].tsx`, `equipment-detail-screen.tsx`, `day-horizon-strip.tsx`):** read-only referentna stranica sa `useLocalSearchParams`, izvezenim `ErrorBoundary`, `parseDetailTermParams` zaštitom za neispravne parametre i deklarativnim `pickedSelection` (bez `useEffect` `setState`, sa automatskim povratkom na `defaultSelectedDayStartMs` pri prelasku ponoći). Prikazuje hero `EquipmentPhoto` (`aspect-[16/10]`), dinamički naslov u zaglavlju, `EquipmentTypeChip` i `EquipmentHourlyPrice` (`<amount> din/h` vizuelno, `"<amount> din po satu"` za čitače ekrana), opis (`"Nema opisa."` kad je prazan), uslovni `Alert status="warning"` bez identiteta drugog korisnika, horizontalnu traku od 31 dana sa automatskim skrolom na izabrani dan, dugme `"Kalendar"` koje otvara ne-svajpabilni `Dialog` sa `Calendar` komponentom u horizontu `0..30`, 3×4 mrežu `DaySlotTile` termina (sa isticanjem prenetog filtera) ili `"Neradni dan"` za vikend, i napomenu `"Ko je rezervisao se ne prikazuje."`. Dugme `"Rezerviši termin"` namerno je skriveno do S3.

## Verifikacija i testiranje

- **Backend testovi (`bun --filter @bumerang/backend test`):** 67/67 testova prošlo kroz 7 Vitest fajlova (`validation.test.ts`, `domain.test.ts`, `availability.test.ts`, `catalog.test.ts`, `equipment.test.ts`, `seed.test.ts`, `users.test.ts`), uključujući prolećni i jesenji DST prelaz, svih 6 stanja zauzetosti, rano vraćanje, sopstveno vs tuđe prekoračenje, neporavnat `dayStartMs`, autorizaciju i privatnost `catalog` upita, i idempotentan `seedDev` sa resetom.
- **Statičke provere i zavisnosti:** `bun install --frozen-lockfile`, `bun run typecheck` (sva 3 workspace-a: `@bumerang/backend`, `@bumerang/admin`, `@bumerang/mobile`), `bun run lint` (`@bumerang/mobile` i `@bumerang/admin`), i `test-integrity.mjs --base master` (`INTEGRITY CLEAN`).
- **Dev Convex i UI kvalitet:** `npx convex dev --once` i dvostruki `npx convex run seed:seedDev '{}'` (`rentalsCreated: 4`, pa `0`); Lucy `inspect` sa 0 grešaka na svim S2 formama i M7 detaljima; `expo export --platform web` i SSR HTTP 200 na svih 7 ruta; ručna provera uživo na Expo Go potvrđena od strane korisnika.

## Van opsega ove isporuke

- Kreiranje rezervacije (M8) i lista, otkazivanje i zamena rezervacija (M9). Planirano za S3.
- Motor obaveštenja, zakazani poslovi i ekran Obaveštenja (M15). Planirano za S4.
- Istorija iznajmljivanja (M14) i link `"Istorija i plaćanja"` u Profilu. Planirano za S4 i S8.
- Preuzimanje, aktivno iznajmljivanje, produženje, vraćanje, kamera, QR skener i prijave problema (M10 do M12, M16). Planirano za S5 do S7.
- Plaćanje karticom (Stripe), PDF predračun i NBS IPS QR (M13). Planirano za S8.
- Push obaveštenja (`expo-notifications`) i uklanjanje push tokena pri odjavi. Planirano za S9.
- Instalacija `@lodev09/react-native-true-sheet` i razvojni nativni build. Odloženo do S5 provere kamere.
