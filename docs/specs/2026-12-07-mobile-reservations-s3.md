# Mobilna aplikacija: rezervacije opreme, pregled, otkazivanje i zamena primerka (S3: M8 i M9)

Datum: 2026-12-07
Status: implementirano (spojeno na `master` zaključno sa `4661783`)

## Problem

Posle isporuke S2 korisnik u mobilnoj aplikaciji mogao je da pregleda katalog dostupne opreme, filtrira po slobodnom terminu i otvori detalje primerka sa kalendarom po satima, ali još nije mogao da rezerviše opremu niti da upravlja svojim rezervacijama. Tab Rezervacije prikazivao je prazno mesto u pripremi, a na ekranu Detalji opreme nije postojao prelaz na rezervaciju. Zbog toga korisnik nije mogao da započne osnovni tok iznajmljivanja (Tok 1, koraci 1 do 4), da otkaže predstojeću rezervaciju niti da zameni primerak kada prethodnik kasni sa vraćanjem opreme.

## Rešenje

Isporučen je kompletan korisnički backend podsistem rezervacija (`reservations`) i pune mobilne funkcionalnosti M8 (Rezervacija i potvrda) i M9 (Moje rezervacije, detalj, otkazivanje i zamena primerka), zajedno sa proširenjem `seedDev` podataka za sva tri demo korisnika.

Sa ekrana Detalji opreme (M7) korisnik dodirom na slobodan sat ili glavno dugme u fiksnom podnožju prelazi na ekran Rezervacija (M8), unapred popunjen izabranim danom i eventualnim terminom iz filtera kataloga. Na M8 vidi eventualno upozorenje o prekoračenju kod drugog korisnika i eventualnu zabranu rezervisanja, bira dan u horizontu od 30 kalendarskih dana, bira opseg slobodnih sati sinhronizovano preko interaktivne 3x4 mreže termina i birača Početak i Kraj, pregleda zaključanu procenu cene i potvrđuje rezervaciju. Server atomski proverava status opreme, pravila radnog vremena u zoni `Europe/Belgrade`, korisničke zabrane (limit od 5 predstojećih rezervacija, aktivno prekoračenje, neplaćeno iznajmljivanje starije od 7 kalendarskih dana) i preklapanje termina, zaključava cenu po satu i dodeljuje poziv na broj po modelu 97. Uspešna potvrda zamenjuje rutu ekranom potvrde rezervacije sa prečicama na listu rezervacija i povratak u katalog (uz zadržan aktivni filter termina).

Na tabu Rezervacije (M9) korisnik vidi brojač u odnosu na ograničenje od 5 predstojećih rezervacija i hronološku listu svojih predstojećih rezervacija. Kada prethodnik kasni sa vraćanjem opreme, kartica prikazuje upozorenje i brze akcije za zamenu primerka i otkazivanje, a svaka kartica vodi i na ekran detalja rezervacije sa zaključanom cenom, prozorom za preuzimanje, mestom za preuzimanje i vraćanje i pozivom na broj. Korisnik može da otkaže rezervaciju uz dijalog potvrde koji odmah oslobađa termin, ili da na ekranu Zamena primerka izabere slobodan dostupan primerak istog tipa uz prikaz nove procene i razlike cene, čime sistem atomski oslobađa stari termin i zauzima novi bez promene poziva na broj.

## Korisničke priče

1. Kao korisnik, na ekranu Detalji opreme (M7) mogu da dodirnem bilo koji slobodan satni termin i odmah otvorim ekran Rezervacija (M8) sa unapred izabranim tim danom i jednosatnim opsegom.
2. Kao korisnik, na ekranu Detalji opreme (M7) imam glavno dugme za prelaz na rezervaciju koje, kada sam došao iz Kataloga sa aktivnim filterom termina, unapred popunjava M8 tim danom i satima.
3. Kao korisnik, na ekranu Detalji opreme zauzeti i prošli termini ostaju neinteraktivni, pa ne mogu greškom da pokrenem rezervaciju nedostupnog sata.
4. Kao korisnik, na ekranu Rezervacija (M8) vidim sažetak izabrane opreme (fotografija, naziv i cena po satu) i biram bilo koji dan u narednih 30 kalendarskih dana preko trake dana ili dijaloga mesečnog kalendara.
5. Kao korisnik, na ekranu Rezervacija mogu da biram opseg sati dodirom na slobodne termine u 3x4 mreži ili preko birača Početak i Kraj, pri čemu su oba prikaza stalno sinhronizovana.
6. Kao korisnik, pre potvrde rezervacije vidim jasan rezime sa terminom, trajanjem u satima, procenom cene i napomenom da se plaća stvarno vreme korišćenja posle vraćanja i da je cena po satu zaključana u trenutku rezervacije.
7. Kao korisnik, kada je oprema trenutno u prekoračenju kod drugog korisnika, na ekranu Rezervacija vidim jasno upozorenje pre potvrde (bez imena drugog korisnika) i dalje mogu da dovršim rezervaciju.
8. Kao korisnik, kada izaberem subotu ili nedelju na ekranu Rezervacija, vidim obaveštenje o neradnom danu umesto termina i ne mogu da potvrdim rezervaciju.
9. Kao korisnik, kada izaberem neispravan opseg sati (kraj nije posle početka, početak je već prošao ili raspon zahvata zauzet sat), dobijam jasnu inline poruku greške i potvrda ostaje blokirana dok ne ispravim izbor.
10. Kao korisnik, kada u istom trenutku drugi korisnik rezerviše deo mog termina, server odbija moju potvrdu i prikazuje tačan konfliktni opseg sati iznad reaktivne mreže termina koja se odmah ažurira, tako da mogu odmah da izaberem drugi termin.
11. Kao korisnik, ako administrator povuče opremu na održavanje ili isključenje pre moje potvrde, rezervacija se odbija sa jasnom porukom da je oprema povučena iz upotrebe.
12. Kao korisnik, ako već imam 5 predstojećih rezervacija, aktivno iznajmljivanje u prekoračenju ili neplaćeno iznajmljivanje starije od 7 kalendarskih dana, vidim jasnu poruku zašto nova rezervacija nije moguća i server takav zahtev uvek odbija.
13. Kao korisnik, mogu da rezervišem različitu opremu u istom terminu, a posle uspešne rezervacije aktivni filter termina u Katalogu ostaje očuvan kako bih odmah mogao da dodam još opreme za isti termin.
14. Kao korisnik, posle uspešne potvrde otvara se ekran potvrde rezervacije sa čipom Rezervisano, rezimeom termina, procenom i početkom prozora za preuzimanje, odakle mogu na Moje rezervacije ili nazad u Katalog bez povratka na već poslatu formu.
15. Kao korisnik, na tabu Rezervacije (M9) vidim brojač predstojećih rezervacija u odnosu na ograničenje od 5 i hronološku listu svih svojih predstojećih rezervacija sa nazivom opreme, fotografijom, danom, satima, statusom Rezervisano i informacijom o preuzimanju.
16. Kao korisnik, kada nemam predstojećih rezervacija, na tabu Rezervacije vidim prazno stanje sa prečicom za otvaranje Kataloga.
17. Kao korisnik, dodirom na bilo koju karticu u listi rezervacija otvaram Detalj rezervacije sa zaključanom cenom po satu, trajanjem, procenom, prozorom za preuzimanje, mestom za preuzimanje i vraćanje i pozivom na broj.
18. Kao korisnik, mogu da otkažem svoju predstojeću rezervaciju uz dijalog potvrde koji objašnjava da se termin oslobađa za druge i da otkazana rezervacija ostaje u istoriji bez iznosa, posle čega se termin odmah oslobađa u kalendaru opreme.
19. Kao korisnik, kada prethodnik kasni sa vraćanjem opreme iz moje rezervacije, vidim upozorenje na kartici u listi i na detalju rezervacije, uz akcije Zameni primerak i Otkaži (čak i ako sam lično u zabrani novih rezervacija, jer zamena nije nova rezervacija).
20. Kao korisnik, na ekranu Zamena primerka vidim trenutnu rezervaciju i listu slobodnih dostupnih primeraka istog tipa za isti termin sa fotografijom, cenom po satu, novom procenom i razlikom u odnosu na trenutnu procenu.
21. Kao korisnik, kada potvrdim zamenu primerka, sistem atomski oslobađa stari termin, zauzima novi primerak po njegovoj trenutnoj ceni i vraća me na osveženi detalj iste rezervacije bez promene poziva na broj.
22. Kao korisnik, ako nema slobodnog primerka istog tipa za zamenu, vidim jasno obaveštenje i mogu da sačekam ili da otkažem rezervaciju; ako je izabrani zamenski primerak zauzet u međuvremenu, dobijam poruku greške i osveženu listu preostalih slobodnih primeraka.
23. Kao korisnik, ako izgubim vezu sa serverom, potvrda rezervacije, otkazivanje i zamena primerka blokiraju se na uređaju uz poruku o nedostatku veze bez gubitka izabranih podataka.

## Arhitektura

Arhitektura nastavlja obrazac dubokih modula iz S0, S1 i S2 sa jednim čistim domenskim šavom, jednim deljenim backend pomoćnikom za dostupnost dana, jednim korisničkim Convex adapterom za rezervacije i jednim mobilnim feature modulom.

### Moduli, šavovi i adapteri

1. **Čist domenski modul `reservationRules` (`packages/backend/convex/lib/reservationRules.ts`, bez Convex importa, ES2017 kompatibilan):**
   Sedi uz postojeće čiste module `time`, `occupancy`, `pricing`, `availability`, `reference`, `equipmentMeta` i `errors`. Kroz mali, deterministički interfejs sakriva pravila rezervacija, korisničkih zabrana, konflikata, zamene primerka i izbora opsega sati, pružajući visoku lokalnost i deljenje između backend mutacija i mobilne aplikacije.
   - Zavisnosti: isključivo čisti moduli `time`, `occupancy`, `availability`, `pricing` i type-only `EquipmentType` iz `equipmentMeta`.
   - Jedini izvor istine za ograničenje od 5 predstojećih rezervacija, 7-dnevno kalendarsko pravilo za neplaćena iznajmljivanja (DST-otporno po beogradskom kalendaru), uslov predstojeće rezervacije (`state === "reserved" && reservedEnd > referenceMs`), proračun konfliktnog raspona sati (uključujući zaokruživanje nepunog sata kod ranog vraćanja naviše), proveru trenutne slobodnosti zamenskog primerka, obračun razlike cene pri zameni, srpsku množinu trajanja, validaciju izbora na formi i čist reducer za izbor raspona sati dodirom.

2. **Deljeni backend pomoćnik `equipmentDayAvailability` (`packages/backend/convex/lib/equipmentDayAvailability.ts`):**
   Deljeni interni pomoćnik između postojećeg `catalog.getDetail` i novog `reservations.getBookingContext` koji paralelno čita `storage.getUrl`, aktivno iznajmljivanje (`by_equipment_and_state`) i dnevna iznajmljivanja jednog primerka (`by_equipment_and_reservedStart`, `.take(50)`), računa 12 termina i flag `isOverdueWithOtherUser` (bez čitanja tuđih `users` redova) i vraća ceo `equipment: Doc<"equipment">` u `ok` varijanti bez dupliranja DB čitanja. Izvozi i zajedničke Convex validatore `daySlotValidator` i `termValidationErrorValidator`.

3. **Korisnički Convex adapter `reservations` (`packages/backend/convex/reservations.ts`):**
   Zaseban adapter za ulogu Korisnik (odvojen od administratorskog `equipment` i budućih admin modula W11–W13). Svaka javna funkcija započinje proverom `requireUser(ctx)`, ima eksplicitne `args` i `returns` validatore i koristi isključivo indeksirana, ograničena `.take(N)` čitanja bez `.filter()` i bez neograničenog `.collect()`. Svi upiti poštuju ADR 0001 (bez `Date.now()`, primaju `todayStartMs` i `currentHourStartMs` normalizovan preko `belgradeHourStart`); sve mutacije koriste serversko vreme `Date.now()` (pretp. 22). `packages/backend/convex/_generated/api.d.ts` regenerisan je preko `npx convex codegen`.
   - Interfejs od 7 javnih funkcija: `getBookingContext`, `create`, `listUpcoming`, `getDetail`, `cancel`, `listSwapCandidates`, `swapEquipment`.
   - Očekivana poslovna odbijanja vraćaju tipiziranu diskriminisanu uniju sa kodom razloga i srpskom porukom. Autorizacioni problemi (`UNAUTHENTICATED`, `FORBIDDEN`) bacaju `ConvexError` preko postojećeg `appError` ugovora.

4. **Proširenje `seedDev` adaptera (`packages/backend/convex/seed.ts`):**
   Idempotentno dodaje dva dostupna mikrofona različitih cena (`Shure MV7`, `Zoom H1n`) i dva nova scenarija iznajmljivanja (`9005`, `9006`) kako bi sva tri demo korisnika odmah pokrila sve tokove S3 uživo, uz očuvanje prethodnih 10 primeraka i 4 iznajmljivanja i čist reset.

5. **Mobilni modul `reservations` (`apps/mobile/src/features/reservations/`, `components/kinds/reservation-kinds.tsx`, HeroUI Native 1.1 + HeroUI Native Pro 1.1 + Expo Router 58):**
   Smešten iznad korenskog autentifikovanog tab okvira sa četiri nove stack rute (`rezervacija/nova`, `rezervacija/potvrda/[id]`, `rezervacije/[id]`, `rezervacije/[id]/zamena`) i zamenom praznog taba `rezervacije`.
   - Sve mutacije prolaze kroz klijentski offline gate (`useGuardedMutation`, ADR 0003).
   - Sve vremenske pretplate koriste `useBelgradeClock`.
   - Katalog zadržava `CatalogFilterProvider` nepromenjenim posle uspešne rezervacije.
   - Korenski `(app)` i `(auth)` stack navigatori koriste `headerBackButtonDisplayMode: 'minimal'` i `title: 'Nazad'` na `(tabs)`, a svi `<ScrollView>` ekrani gurnuti na stack koriste `contentInsetAdjustmentBehavior="automatic"` kako na iOS 26 Liquid Glass zaglavlje ne bi prekrivalo vrh sadržaja i kako se u dugmetu za povratak ne bi prikazivalo `"(tabs)"`.

### Tok podataka i obrada grešaka

- **Reaktivno čitanje:** Svi ekrani (M7, M8, potvrda, M9 lista, M9 detalj, M9 zamena) pretplaćeni su na žive Convex upite bez ručnog osvežavanja (pretp. 45).
- **Konkurentnost (OCC):** Mutacije `create` i `swapEquipment` čitaju iznajmljivanja ciljnog primerka za taj beogradski dan preko indeksa `by_equipment_and_reservedStart` unutar iste transakcije pre upisa. Convex OCC serijalizuje istovremene rezervacije ili zamene istog termina, pa druga dobija strukturiran odgovor o konfliktu sa tačnim preklapajućim rasponom sati ili `candidate_unavailable`.
- **Otpornost ruta i offline zaštita:** Svaka nova stack ruta izvozi `ErrorBoundary` preko deljenog `RouteErrorView`. Nedostatak veze sa serverom presreće `useGuardedMutation`, čuva korisnikov unos i prikazuje `"Nema veze sa serverom. Akcija nije izvršena."` u inline `Alert status="danger"` baneru.

## Implementacione odluke (kako je izgrađeno)

### Čist domenski modul `reservationRules`

- **Konstante:** `MAX_UPCOMING_RESERVATIONS = 5`, `UNPAID_BLOCK_DAYS = 7`.
- **Predstojeća rezervacija (`isUpcomingReservation`):** Vraća `true` ako i samo ako je `state === "reserved"` i `reservedEnd > referenceMs`. Rezervacija kojoj je `reservedEnd` već prošao pre uvođenja S4 cron posla ne zauzima mesto u limitu od 5, ne pojavljuje se u listi predstojećih i odbija otkazivanje ili zamenu.
- **Korisničke zabrane novih rezervacija (`evaluateBookingEligibility`):** Proverava tri nezavisne zabrane fiksnim redosledom prioriteta:
  1. `user_overdue`: aktivno iznajmljivanje sa `isActiveRentalOverdue(r, referenceMs)` (pretp. 5), bira najstarije po `overdueSince ?? reservedEnd`. Poruka: `"Ne možeš da rezervišeš dok ne vratiš <naziv opreme>."`
  2. `user_unpaid_blocked`: završeno ili zatvoreno iznajmljivanje sa `paymentStatus === "unpaid"`, poznatim `actualEnd` i `belgradeDayStart(todayStartMs) >= addCalendarDays(belgradeDayStart(actualEnd), 7)` (pretp. 27, ispravno preko prolećnog 23h i jesenjeg 25h DST prelaza), bira najstarije po `actualEnd`. Poruka: `"Imaš neplaćeno iznajmljivanje starije od 7 dana (<iznos> din). Plati ga da bi rezervisao."`
  3. `limit_reached`: najmanje 5 predstojećih rezervacija (`isUpcomingReservation === true`). Poruka: `"Već imaš 5 predstojećih rezervacija. Iskoristi ili otkaži neku pre nove rezervacije."`
- **Konflikt zauzetosti (`findOverlappingConflict`):** Proverava iznajmljivanja preko `occupiedInterval` (poštujući rano vraćanje, pretp. 15). Bira najranije preklapajuće iznajmljivanje po `interval.start`, računa `[max(startMs, interval.start), min(endMs, interval.end))`, zaokružuje ne-celosatni kraj naviše na sledeći pun sat (`Math.ceil(overlapEnd / 3_600_000) * 3_600_000`, npr. rano vraćanje u `09:15` prijavljuje `"09–10"`, nikad `"09–09"`), i razlikuje tuđu rezervaciju (`"Termin više nije slobodan. Drugi korisnik je upravo rezervisao <raspon>. Izaberi drugi termin."`) od sopstvene (`"Već imaš rezervaciju ove opreme u terminu <raspon>."`).
- **Zamena primerka (`isCandidateFreeNow`, `computeSwapEstimate`, `formatSignedPriceDelta`):**
  - `isCandidateFreeNow(rentals, nowMs)` vraća `true` samo bez `active` iznajmljivanja i bez `reserved` rezervacije u toku (`reservedStart <= nowMs && nowMs < reservedEnd`, pretp. 10).
  - `computeSwapEstimate` računa `currentEstimate`, `newEstimate` i `priceDelta` u celim dinarima; `formatSignedPriceDelta` formatira `"(+120)"`, `"(−120)"` (Unicode minus `\u2212`) ili `""` za `0`.
- **Validacija i izbor sati na formi (`validateBookingSelection`, `defaultBookingSelection`, `computeNextSlotRange`, `parseBookingRouteParams`, `formatDurationHours`, `EQUIPMENT_TYPE_AVAILABLE_HEADINGS`):**
  - `validateBookingSelection` najpre proverava horizont (0..30 dana) i radni dan; za neradni dan ili dan van horizonta vraća samo grešku polja `"day"` čak i kada su `startHour`/`endHour` jednaki `null`. Za validan radni dan sa `null` satima vraća `"Izaberi početni sat."` / `"Izaberi krajnji sat."`, a za kompletne sate delegira na `validateTermFilter` i dodatno proverava `hasBusySlotInRange`.
  - `computeNextSlotRange` ignoriše zauzete/prošle sate i proširuje postojeći opseg samo kada su svi sati u njemu `"free"`; ako opseg zahvata zauzet ili prošao sat, sledeći dodir slobodnog sata resetuje izbor na `[tappedHour, tappedHour + 1)`.
  - `parseBookingRouteParams` čuva sintaksno ispravne raspone na radnim danima u horizontu čak i kada su u međuvremenu postali prošli ili zauzeti, kako bi `validateBookingSelection` prikazao preciznu inline poruku.

### Convex ugovori (`reservations`)

Postojeća šema nije menjana jer svi potrebni indeksi već postoje. Dopunjen je ADR 0001 za `reservationRules` i `reservations.*` upite.

1. **`reservations.getBookingContext` (query):**
   Ulaz `{ equipmentId, dayStartMs, todayStartMs, currentHourStartMs }`; izlaz `not_found | unavailable | invalid_day | ok`. Koristi `loadEquipmentDayAvailability` i `loadUserEligibilityBlock` (indeksirana ograničena čitanja: `by_user_and_state_and_reservedStart` opadajuće `.take(50)` da istorijski neistekli redovi ne istisnu predstojeće, `by_user_and_paymentStatus_and_actualEnd` sa `.gte("actualEnd", 0)` `.take(100)`, i najviše jedno `db.get("equipment", ...)` samo kada postoji aktivno prekoračenje).
2. **`reservations.create` (mutation):**
   Ulaz `{ equipmentId, dayStartMs, startHour, endHour }`; izlaz `{ status: "ok", rentalId, referenceNumber }` ili tipizirana greška (`equipment_unavailable`, `invalid_term`, `user_overdue`, `user_unpaid_blocked`, `limit_reached`, `slot_conflict`). Na serverskom vremenu `Date.now()` redom proverava `requireUser`, status `available`, `validateTermFilter`, `evaluateBookingEligibility`, OCC preklapanja preko `by_equipment_and_reservedStart`, dodeljuje sekvencijalni broj i Model 97 poziv na broj preko `allocateRentalReference` i upisuje `rentals` red sa zaključanim `pricePerHour`. Namerno ne upisuje `pickup_available` obaveštenja (dolazi u S4).
3. **`reservations.listUpcoming` (query):**
   Ulaz `{ todayStartMs, currentHourStartMs }`; izlaz `{ items, upcomingCount, maxUpcoming }`. Čita korisnikove `reserved` redove preko `by_user_and_state_and_reservedStart`, zadržava `reservedEnd > belgradeHourStart(currentHourStartMs)`, sortira hronološki rastuće po `reservedStart` i računa `pickupWindowStartMs`, `isPickupWindowOpen` i `isPredecessorLate` (`activeRental.userId !== user._id && isActiveRentalOverdue(...)`).
4. **`reservations.getDetail` (query):**
   Ulaz `{ rentalId, todayStartMs, currentHourStartMs }`; izlaz `not_found` | `not_upcoming` (`effectiveState: "active" | "completed" | "closed" | "cancelled" | "expired"`) | `ok`. Tuđe ili nepostojeće rezervacije uvek vraćaju `not_found`. Čita `pickupPoints.first()` sa podrazumevanim `"Mesto za preuzimanje i vraćanje"`.
5. **`reservations.cancel` (mutation):**
   Ulaz `{ rentalId }`; proverava `requireUser`, vlasništvo, `state === "reserved"` i `reservedEnd > Date.now()`, postavlja `state: "cancelled"` i `cancelReason: "user"`.
6. **`reservations.listSwapCandidates` (query):**
   Ulaz `{ rentalId, todayStartMs, currentHourStartMs }`; izlaz `not_found | not_upcoming | not_overdue | ok`. Vraća `not_overdue` ako trenutni primerak nije u prekoračenju kod drugog korisnika (uključujući slučaj kada sam korisnik drži aktivno prekoračenje na tom primerku). Čita `available` primerke istog tipa preko `by_type_and_status`, isključuje trenutni primerak, primerke u prekoračenju, primerke sa preklapanjem u `[reservedStart, reservedEnd)` i (kada je `isPickupWindowOpen`) primerke za koje `isCandidateFreeNow` nije `true`. Sortira po nazivu (`sr-Latn-RS`).
7. **`reservations.swapEquipment` (mutation):**
   Ulaz `{ rentalId, targetEquipmentId }`; izlaz `{ status: "ok", newPricePerHour, newEstimatedAmount }` ili greška (`not_found`, `not_upcoming`, `not_overdue`, `candidate_unavailable`). Namerno preskače `evaluateBookingEligibility` (pretp. 5 i 27). Paralelno učitava proveru prekoračenja prethodnika i trenutnu opremu, atomski ponavlja sve provere nad ciljnim primerkom na serverskom vremenu `Date.now()` i patch-uje samo `{ equipmentId: target._id, pricePerHour: target.pricePerHour }`, čuvajući `referenceNumber` i `number`.

### Proširenje `seedDev`

Postojećih 10 primeraka opreme i 4 iznajmljivanja (`9001..9004`) ostaju nepromenjeni. Idempotentno su dodati:
- `Shure MV7` (`seed000000000011`, `240 din/h`, `available`, period kontrole 60 dana) i `Zoom H1n` (`seed000000000012`, `120 din/h`, `available`, period kontrole 60 dana).
- Rezervacija `9005` za `marko_p` na `Rode Wireless Pro` (`reserved`, naredni radni dan `09:00–11:00`, zaključana cena `180 din/h`) za test upozorenja o kašnjenju i zamene sa `+120` / `−120` razlikom.
- Završeno neplaćeno iznajmljivanje `9006` za `jelena_j` na `Manfrotto 055XPRO3` (`completed`, `paymentStatus: "unpaid"`, `10:00–12:00`, `amount: 240`, radni dan najmanje 10 kalendarskih dana unazad) za test 7-dnevne neplaćene zabrane.

### Mobilna aplikacija i HeroUI Native / Pro dizajn

- **Rute (`apps/mobile/src/app/(app)/`):** Četiri stack rute iznad tabova (`rezervacija/nova.tsx`, `rezervacija/potvrda/[id].tsx` sa `headerBackVisible: false` i `gestureEnabled: false`, `rezervacije/[id].tsx`, `rezervacije/[id]/zamena.tsx`, svaka sa izvezenim `ErrorBoundary` preko `RouteErrorView`), plus zamena placeholder taba `(tabs)/rezervacije.tsx`. Sibling dinamičke rute `rezervacije/[id].tsx` i `rezervacije/[id]/zamena.tsx` provereno rade u Expo Router 58 (`expo export --platform web` i Expo Go).
- **Komponente:** Isključivo `heroui-native` (`Alert`, `Button`, `Card` sa `Card.Body`, `Chip`, `Description`, `Dialog`, `FieldError`, `Label`, `PressableFeedback`, `Radio`, `Select` sa `presentation="dialog"` i `isSwipeable={false}`, `Separator`, `SkeletonGroup`, `Spinner`, `Surface`, `Typography`, `useToast`) i `heroui-native-pro` (`Calendar`, `EmptyState`, `RadioButtonGroup` sa `RadioButtonGroup.Item` i `RadioButtonGroup.ItemContent`). Bez novih nativnih modula.
- **M7 nadogradnja (`equipment-detail-screen.tsx`):** Slobodni `DaySlotTile` elementi su klikabilni preko `PressableFeedback` (zauzeti i prošli ostaju neinteraktivni `<View>`), a fiksno podnožje prikazuje `"Rezerviši izabrani termin"` ili `"Rezerviši termin"`.
- **M8 (`booking-screen.tsx`, `booking-schema.ts`, `booking-confirmation-screen.tsx`):**
  - Sinhronizovana 3x4 mreža termina i `Početak`/`Kraj` `Select` dijalozi, uz `dayScopeKey`-vezanu obradu grešaka i `isSubmitting` / `isSubmittingRef` zaštitu koja blokira promenu dana, kalendara i termina dok je mutacija u toku.
  - Ekran potvrde (`router.replace`) prikazuje indikator uspeha, `"Termin je rezervisan"`, čip `Rezervisano`, 4 `DetailRow` reda i prečice `"Moje rezervacije"` i `"Nazad u katalog"` (`router.dismissTo`) koje čuvaju `CatalogFilterProvider`.
- **M9 (`reservations-list-screen.tsx`, `reservation-detail-screen.tsx`, `swap-equipment-screen.tsx`, `cancel-reservation-dialog.tsx`):**
  - Tab `Rezervacije` prikazuje brojač `"<N> od najviše 5 predstojećih"` i hronološku listu bez segmenta `Istorija`. Na kartici su akcije `"Zameni primerak"` i `"Otkaži"` van `PressableFeedback` kontejnera radi čiste pristupačnosti.
  - Detalj rezervacije prikazuje zaključanu cenu, sve detalje termina, mesta i poziva na broj (bez dugmeta za kopiranje jer `expo-clipboard` nije instaliran), kontekstualni baner, uslovno dugme `"Zameni primerak"` i `"Otkaži rezervaciju"` (`danger-soft`), bez M10/M16 dugmadi.
  - Deljeni `CancelReservationDialog` (`Dialog`, `isSwipeable={false}`, `max-w-md`) koristi `useGuardedMutation(api.reservations.cancel)` i Toast `"Rezervacija je otkazana."`.
  - Ekran `Zamena primerka` koristi `RadioButtonGroup` (`variant="secondary"`), automatski briše nestalog kandidata iz RHF stanja (u `useEffect` na promenu `candidates` i neposredno pre `handleSubmit`), demontira formu kada `candidates` postane prazan (čisteći zastarele greške trke), štiti se od dvostrukog klika preko `isSubmittingRef` i posle uspeha prikazuje Toast `"Primerak je zamenjen."` uz povratak na osveženi detalj.
- **iOS 26 zaglavlje i back dugme (`4661783`):** Svi gurnuti stack ekrani koriste `contentInsetAdjustmentBehavior="automatic"` za providni Liquid Glass header, a `(app)` i `(auth)` stack-ovi koriste `headerBackButtonDisplayMode: 'minimal'` uz `title: 'Nazad'` na `(tabs)`.

## Verifikacija i testiranje

- **Backend testovi (`bun --filter @bumerang/backend test`):** 80/80 testova prošlo kroz 9 Vitest fajlova (uključujući 6 testova u `convex/lib/reservationRules.test.ts`, 7 integracionih testova u `convex/reservations.test.ts` i ažurirani `convex/seed.test.ts` za 12 primeraka i 6 iznajmljivanja). Pokriveni su: ograničenje od 5 (isključujući istekle), 7-dnevna neplaćena zabrana preko prolećnog/jesenjeg DST prelaza, zaokruživanje nepunog sata kod ranog vraćanja (`09:15` -> `"09–10"`), zabrana da sopstveno prekoračenje aktivira zamenu, OCC trke u `create` i `swapEquipment`, zaključavanje cene, očuvanje poziva na broj pri zameni, privatnost i autorizacija.
- **Statičke provere i build:** `bun run typecheck` (sva 3 workspace-a), `bun run lint` (`@bumerang/mobile` i `@bumerang/admin`, 0 grešaka/upozorenja), `bunx expo export --platform web`, `test-integrity.mjs --base master` (`INTEGRITY CLEAN`) i Lucy `inspect` sweep (`0 errors, 0 warnings, 0 info` na svih 12 S3 mobilnih fajlova).
- **Dev Convex i uživo Expo Go:** `npx convex dev --once` i dvostruki idempotentni `npx convex run seed:seedDev '{}'` (`equipmentCreated: 2, rentalsCreated: 2`, zatim sve nule); ručna provera na iOS Expo Go otkrila i potvrdila popravku iOS 26 header inset-a i back dugmeta (`4661783`).

## Van opsega ove isporuke

- Administratorski pregled iznajmljivanja (W11), detalj iznajmljivanja (W12) i kalendar rezervacija (W13) u veb aplikaciji. Planirano za poseban admin slice.
- Motor obaveštenja (`notify`, `reevaluateEquipment`), cron istek rezervacija u stanje `Isteklo`, `pickup_available` obaveštenje pri kreiranju u prozoru za preuzimanje, `predecessor_late`/`predecessor_returned` obaveštenja i ekran Obaveštenja (M15). Planirano za S4 i S6.
- Istorija iznajmljivanja (M14) i segment `Predstojeće | Istorija` na tabu Rezervacije. Planirano za S4 i S8.
- Potvrda preuzimanja skeniranjem QR koda (M10), aktivno iznajmljivanje i produženje (M11), vraćanje opreme (M12) i kamera/razvojni nativni build. Planirano za S5.
- Prijava problema iz rezervacije pre preuzimanja (M16) i dugme `"Prijavi problem"` na detalju rezervacije. Planirano za S7.
- Plaćanje karticom (Stripe), predračun sa NBS IPS QR kodom (M13) i dugme `"Plati neplaćeni iznos"` u poruci zabrane. Planirano za S8.
- Push obaveštenja (`expo-notifications`). Planirano za S9.
