# Preuzimanje, aktivno iznajmljivanje i vraćanje (S5)

Datum: 2026-12-09
Status: implementirano (spojeno na `master` zaključno sa `c425032`)

## Problem

Posle S4 korisnik rezerviše opremu i dobija obaveštenje da je preuzimanje moguće, ali tu tok staje. Ne može da potvrdi preuzimanje, rezervacija nikad ne postaje Aktivno i vremenski motor je posle rezervisanog kraja prebaci u Isteklo iako je korisnik možda stajao pored opreme. Tab Aktivno je prazno mesto „u pripremi“, nema trenutnog iznosa, produženja ni vraćanja, pa nijedno iznajmljivanje ne može da dođe do stanja Završeno, sa konačnim iznosom i fotografijama koje administrator već očekuje u W12. Korisnik ne može ni da prijavi problem sa opremom koju drži.

## Rešenje

Korisnik na detalju rezervacije bira „Skeniraj QR i preuzmi“, kamerom skenira QR nalepnicu sa primerka i potvrđuje. Server po svom vremenu proverava prozor za preuzimanje, da je oprema slobodna i da kod pripada baš tom primerku, beleži stvarni početak i šalje obaveštenje da je iznajmljivanje počelo. Svaka greška ima jasnu poruku, a kad prethodnik kasni nudi se zamena primerka ili otkazivanje.

Tab Aktivno prikazuje opremu kod korisnika: trajanje i trenutni iznos koji se osvežavaju po vremenu servera, vreme preuzimanja, rezervisani kraj i oznaku prekoračenja kad kraj prođe. Odatle korisnik produžava iznajmljivanje u celim satima (do 20:00, dok su sledeći sati slobodni), prijavljuje problem sa opisom i fotografijom (kamera ili galerija) i vraća opremu.

Vraćanje ima tri koraka: skeniranje QR koda mesta za preuzimanje i vraćanje u radno vreme, 1 do 3 fotografije snimljene sistemskom kamerom i potvrda. Fotografije se kompresuju na telefonu i šalju tek na potvrdu, zajedno sa završetkom iznajmljivanja, pa se ništa ne beleži napola. Server računa konačan iznos, završava iznajmljivanje (Neplaćeno, ili Plaćeno kad je iznos 0 din), oslobađa ostatak termina i šalje obaveštenje o završetku. Sat pre rezervisanog kraja stiže podsetnik, uz ponudu produženja kad je moguće.

Spike od 2026-12-09 (`docs/notes/2026-12-09-camera-qr-spike.md`) je potvrdio da sve ovo radi u Expo Go na SDK 58 na iPhone-u, bez development builda.

## Korisničke priče

### Preuzimanje (M10)

1. Kao korisnik, na detalju rezervacije vidim dugme „Skeniraj QR i preuzmi“; pre otvaranja prozora za preuzimanje dugme je onemogućeno i piše od kog sata je preuzimanje moguće.
2. Kao korisnik, dugme otvara skener preko celog ekrana sa uputstvom „Skeniraj QR nalepnicu sa uređaja“ i nazivom opreme.
3. Kao korisnik, kad skener prepozna kod, kamera staje i vidim „Potvrdi preuzimanje“ i „Skeniraj ponovo“.
4. Kao korisnik, posle potvrde koja uspe iznajmljivanje postaje Aktivno sa stvarnim početkom po vremenu servera, vidim potvrdu „Iznajmljivanje je počelo“ i prelazim na tab Aktivno.
5. Kao korisnik, posle preuzimanja dobijam obaveštenje „Iznajmljivanje je počelo“ sa vremenom preuzimanja i rezervisanim krajem.
6. Kao korisnik, kad preuzmem ranije od rezervisanog početka (npr. u 9:40 za termin od 10:00), obračun teče od 9:40, a termin u kalendaru ostaje 10:00–13:00.
7. Kao korisnik, kad skeniram nalepnicu druge opreme ili kod mesta, vidim „Ovaj QR kod ne pripada opremi iz rezervacije.“ i rezervacija ostaje Rezervisano.
8. Kao korisnik, kad skeniram kod koji sistem ne prepoznaje, vidim „QR kod nije prepoznat.“
9. Kao korisnik, kad pokušam pre otvaranja prozora, vidim „Preuzimanje je moguće od HH:MM.“
10. Kao korisnik, kad pokušam u trenutku rezervisanog kraja ili posle, vidim „Termin je završen. Preuzimanje više nije moguće.“
11. Kao korisnik, kad opremu zauzima tuđa rezervacija čiji termin traje ili tuđe iznajmljivanje pre svog rezervisanog kraja, vidim „Oprema je zauzeta do HH:MM.“
12. Kao korisnik, kad tuđe iznajmljivanje te opreme pređe svoj rezervisani kraj, vidim „Oprema kasni sa vraćanjem.“ uz dugmad „Zameni primerak“ i „Otkaži rezervaciju“.
13. Kao korisnik, kad oprema u međuvremenu nema status Dostupna, vidim „Oprema trenutno nije dostupna za preuzimanje.“
14. Kao korisnik koji kasni sa drugom opremom ili ima neplaćeno iznajmljivanje, ipak mogu da preuzmem rezervaciju koja mi je već dodeljena.
15. Kao korisnik bez dozvole za kameru, vidim „Za skeniranje je potrebna dozvola za kameru.“ i dugme koje traži dozvolu ili otvara podešavanja.
16. Kao korisnik bez veze sa serverom, vidim „Nema veze sa serverom. Akcija nije izvršena.“ i rezervacija ostaje Rezervisano.

### Aktivno iznajmljivanje i produženje (M11)

17. Kao korisnik bez aktivnog iznajmljivanja, na tabu Aktivno vidim „Trenutno nemaš opremu kod sebe.“ i vezu na moje rezervacije.
18. Kao korisnik sa jednim aktivnim iznajmljivanjem, tab Aktivno odmah prikazuje njegov detalj.
19. Kao korisnik sa više aktivnih iznajmljivanja, vidim listu kartica (naziv, trajanje, trenutni iznos, U toku ili Kasni) i biram jedno.
20. Kao korisnik, na detalju vidim naziv opreme, rezervisani termin sa cenom po satu, trajanje, trenutni iznos, vreme preuzimanja i rezervisani kraj sa preostalim vremenom.
21. Kao korisnik, trajanje i trenutni iznos se osvežavaju sami, po vremenu servera, i iznos je uvek onoliko koliko bih platio da vratim opremu sada.
22. Kao korisnik u prekoračenju, vidim „Kasniš N min.“, da obračun teče dok ne vratim opremu, rezervisani kraj označen kao prošao i čip Kasni; produženje se ne nudi.
23. Kao korisnik, biram „Produži“ i vidim moguće nove krajeve u celim satima, svaki sa dodatnim satima i procenom dodatnog iznosa po istoj ceni po satu.
24. Kao korisnik, kad je neki kasniji sat zauzet, vidim „Sat HH–HH je zauzet, pa je produženje moguće najviše do HH:00.“ i nude mi se samo krajevi do tog sata.
25. Kao korisnik, posle produženja vidim „Produženo do HH:00“, a rezervisani kraj se pomera; cena po satu ostaje ista.
26. Kao korisnik, produženje nije moguće kad je rezervisani kraj već 20:00, kad je prvi sledeći sat zauzet, kad sam u prekoračenju, kad kasnim sa drugom opremom i kad oprema više nema status Dostupna; za svaki slučaj vidim razlog.
27. Kao korisnik, sat pre rezervisanog kraja dobijam podsetnik „Još sat vremena“ sa krajem i, kad je produženje moguće, do kog sata mogu da produžim.
28. Kao korisnik koji je preuzeo opremu u poslednjem satu termina, ne dobijam podsetnik sat pre kraja.
29. Kao korisnik koji je produžio iznajmljivanje, podsetnik stiže ponovo sat pre novog kraja.
30. Kao korisnik, dodir na obaveštenje o početku ili podsetnik otvara aktivno iznajmljivanje dok je Aktivno, a posle toga Istoriju.

### Vraćanje (M12)

31. Kao korisnik, iz aktivnog iznajmljivanja biram „Vrati opremu“ i vidim korak 1 od 3: skeniranje QR koda mesta, sa napomenom gde je kod.
32. Kao korisnik van radnog dana između 08:00 i 20:00 (uključujući tačno 20:00), vidim „Mesto je zatvoreno. Vraćanje je moguće od <dan> u 08:00.“, a obračun teče dalje.
33. Kao korisnik, kad skeniram kod koji nije kod mesta, vidim „Skeniraj kod mesta za preuzimanje i vraćanje.“; za nepoznat kod „QR kod nije prepoznat.“
34. Kao korisnik, u koraku 2 snimam od 1 do 3 fotografije sistemskom kamerom; galerija nije ponuđena, a posle treće fotografije nema više snimanja.
35. Kao korisnik, mogu da uklonim snimljenu fotografiju i snimim novu.
36. Kao korisnik, kad potvrdim bez fotografije, vidim „Fotografija je obavezna.“ i iznajmljivanje ostaje Aktivno.
37. Kao korisnik, na potvrdu vidim da se fotografije šalju, a posle uspeha korak 3 prikazuje Završeno, status plaćanja, konačan iznos sa obračunom (cena po satu × minuti ÷ 60), opremu, stvarno vreme i trajanje i broj sačuvanih fotografija.
38. Kao korisnik koji je vratio opremu pre rezervisanog kraja, vidim da je ostatak termina oslobođen, a sledeći korisnik te opreme može odmah da je preuzme.
39. Kao korisnik, konačan iznos se računa od preuzimanja do vraćanja po vremenu servera, po ceni zapamćenoj pri rezervaciji ili zameni.
40. Kao korisnik, iznajmljivanje sa iznosom 0 din odmah je Plaćeno.
41. Kao korisnik, posle vraćanja dobijam obaveštenje „Iznajmljivanje je završeno“ sa vremenom, trajanjem i iznosom; dodir otvara Istoriju.
42. Kao korisnik bez veze sa serverom, ili kad slanje fotografija ne uspe, vidim „Vraćanje nije zabeleženo, obračun teče dalje.“, fotografije ostaju na ekranu i mogu da pokušam ponovo.
43. Kao korisnik bez dozvole za kameru, vidim „Za vraćanje je potrebna dozvola za kameru.“
44. Kao administrator, u W12 vidim fotografije sa vraćanja, stvarno vreme i konačan iznos završenog iznajmljivanja, bez osvežavanja.

### Prijava problema iz aktivnog iznajmljivanja (M16)

45. Kao korisnik, iz aktivnog iznajmljivanja biram „Prijavi problem“, upisujem opis i dodajem jednu fotografiju, snimljenu kamerom ili izabranu iz galerije.
46. Kao korisnik, vidim brojač znakova opisa (N / 300) i poruku kad je opis kraći od 10 ili duži od 300 znakova.
47. Kao korisnik, fotografija je obavezna, a izabrana iz galerije mora biti JPG ili PNG i najviše 5 MB posle kompresije.
48. Kao korisnik, posle slanja vidim „Prijava je poslata.“ i vraćam se na aktivno iznajmljivanje; prijava ne menja status opreme.
49. Kao administrator, novu prijavu vidim u W12 tog iznajmljivanja i u brojačima W1 i W6 (lista prijava W14 dolazi u S7).

### Podrška za demonstraciju

50. Kao administrator, mogu da odštampam QR kod mesta za preuzimanje i vraćanje iz veb aplikacije.
51. Kao razvojni tim, jednom komandom pomeramo i aktivno iznajmljivanje u odnosu na sadašnji trenutak, da bismo bez čekanja prikazali podsetnik sat pre kraja i prekoračenje.

## Arhitektura

Arhitektura sledi ADR 0001 (čisti domenski moduli, upiti bez `Date.now()`), ADR 0003 (klijentski offline gate) i ADR 0004 (cron na svaki minut sa pečatima). Izabran je pristup sa novim adapterom za životni ciklus posle rezervacije i čistim modulom pravila, umesto širenja `reservations` (već oko 1000 linija, sve za stanje Rezervisano) ili jedne generičke mutacije prelaza.

### Moduli

1. **Čist modul `rentalLifecycle`** (`convex/lib/`, bez Convex importa, ES2017). Mali interfejs koji krije pretp. 8–10, 13–16, 21 i 22, sa eksplicitnim `now`:
   - `pickupDecision({ rental, scannedEquipmentId, scannedIsPlace, equipmentStatus, activeHolder, runningReservation, now })` → `{ ok: true }` ili `{ ok: false, reason, message, at? }`, uz pomoćnik `findRunningReservation(rows, selfId, now)`. Razlozi, redom provere (vreme, slobodna oprema, kod, kako kaže 6/Potvrda preuzimanja): `not_reserved`, `too_early` (at = početak prozora), `ended`, `equipment_unavailable`, `predecessor_late`, `busy_until` (at = kraj zauzetosti), `wrong_code`, `unknown_code`.
   - `returnDecision({ rental, scannedIsPlace, scannedKnown, photoCount?, now })` → `{ ok: true }` ili `not_active`, `place_closed` (at = `nextReturnPossibleAt(now)`), `wrong_place`, `unknown_code`, `photos_required`, `too_many_photos`.
   - `extensionOptions({ rental, equipmentStatus, otherRentals, userOverdueElsewhere, now })` → `{ options: [{ end, addedHours, addedEstimate }], maxEnd, blocked: { reason, message } | null, notice: string | null }`. Kandidati su celi sati posle `reservedEnd` do 20:00 istog dana; red se prekida na prvom satu koji se preklapa sa zauzetošću drugog iznajmljivanja tog primerka (`occupiedInterval`). Razlozi blokade: `overdue`, `user_overdue_elsewhere`, `equipment_unavailable`, `at_closing`, `next_hour_busy`.
   - `endReminderDue(rental, now)`: Aktivno, bez `endReminderSentAt`, `reservedEnd − 1 h <= now < reservedEnd` i `actualStart < reservedEnd − 1 h`; `activeRentalSnapshot(rental, serverNow)` daje trajanje, trenutni iznos i prekoračenje.
   - Svi srpski tekstovi odbijanja su ovde, pa backend, mobilna i admin aplikacija dele iste rečenice.
   - QR sadržaj se ne parsira na klijentu: server ga traži u `equipment.by_qrCode` i `pickupPoints.by_qrCode`.
2. **Pomoćnik `extensionInputs`** (`convex/lib/`): `loadExtensionInputs(ctx, rental, now)` i `evaluateExtension(ctx, rental, now)` učitavaju zauzetost primerka istog dana i prekoračenja korisnika na drugim stavkama za `rentals.getExtensionOptions`, `rentals.extend` i korak 3 u `timeEngine.runTick` bez dupliranja pravila.
3. **Pomoćnik `finalizeRental`** (`convex/lib/`): `finalizeRental(ctx, rental, endAt, { kind: "return", photoIds })` u jednoj transakciji upisuje `actualEnd`, `amount` (`calculateRentalAmount`), `state: completed`, `returnPhotoIds`, `paymentStatus: unpaid` ili `paid` sa `paymentMethod: none` i `paidAt` kad je iznos 0; šalje `rental_completed`; poziva `reevaluateEquipment(ctx, equipmentId, endAt)`. Vraća sažetak za završni ekran. W15 u S6 dodaje granu `{ kind: "close", note, closedBy }`.
4. **Korisnički adapter `rentals`** (`convex/`), sve sa `requireUser` i proverom vlasništva (tuđa ili nepoznata stavka: `NOT_FOUND`):
   - Upiti: `listActive()`, `getActive({ rentalId })`, `getExtensionOptions({ rentalId, currentHourStartMs })`.
   - Mutacije: `pickup({ rentalId, qrPayload })`, `verifyReturnPlace({ rentalId, qrPayload })` (bez upisa), `completeReturn({ rentalId, qrPayload, photoIds })`, `extend({ rentalId, newEnd })`, `reportProblem({ rentalId, description, photoId })`, `generatePhotoUploadUrl()`.
5. **Adapter `clock`** (`convex/`): mutacija `now()` vraća `Date.now()` servera, za razliku između sata telefona i servera (pretp. 22). Upit ne sme da čita vreme (ADR 0001), pa je ovo mutacija bez upisa.
6. **Vremenski motor**: `runTick` dobija korak 3, podsetnik o kraju, posle isteka i otvaranja prozora.
7. **`notificationMessages`**: šabloni `rental_started`, `end_reminder`, `rental_completed`. **`notifications.list`**: cilj `{ kind: "active", rentalId }`.
8. **Razvojni adapter `dev`**: `shiftRental` radi i nad stavkom u stanju Aktivno.
9. **Admin adapter `pickupPoints`**: upit `get` (`requireAdmin`) za štampu QR koda mesta.
10. **Mobilni modul `rentals`** (`apps/mobile/src/features/rentals/`): skener, Aktivno (lista i detalj), produženje, vraćanje u tri koraka, prijava problema i hookovi `useServerClock`, `useCameraAccess`, `usePhotoCapture` (sistemska kamera ili galerija i kompresija), `usePhotoUpload` (offline gate i slanje).
11. **Admin**: stranica `/oprema/mesto/qr` za štampu QR koda mesta (`pickup-point-qr-print.tsx`) sa postojećom `QrCodeSvg` komponentom i vezom „QR kod mesta“ u zaglavlju pregleda opreme.

### Tok podataka

- **Preuzimanje.** Klijent šalje sirov QR sadržaj kroz `useGuardedMutation`. Mutacija čita stavku, opremu, primerak iz skeniranog koda, aktivno iznajmljivanje tog primerka (`by_equipment_and_state`, `.first()`) i rezervaciju čiji termin traje (`by_equipment_and_reservedStart`, `reservedStart <= now`, opadajuće, ograničeno), poziva `pickupDecision`, pa upisuje `state: active` i `actualStart: now` i zove `notify(rental_started)`. Sve u jednoj transakciji; dva telefona koja istovremeno preuzimaju isti primerak serijalizuje Convex OCC, a drugi dobija „Oprema je zauzeta do …“. `reevaluateEquipment` se ne poziva (preuzimanje nikome ne oslobađa opremu).
- **Aktivno.** `listActive` čita `by_user_and_state_and_reservedStart` (Aktivno, ograničeno), sortira po `reservedEnd`, i vraća `rentalId`, broj, opremu (naziv, tip, URL fotografije), `pricePerHour`, `reservedStart`, `reservedEnd`, `actualStart` i naziv mesta. Upiti nemaju vremenske argumente; klijent računa `serverNow = Date.now() + offset` i iz njega trajanje (`formatDuration(startedMinutes)`), trenutni iznos (`calculateRentalAmount`) i prekoračenje (`serverNow >= reservedEnd`). Offset daje `clock.now` pri fokusu ekrana i povratku aplikacije u prvi plan (0 dok odgovor ne stigne ili bez veze). Ekran se osvežava na 15 s i na granici minuta.
- **Produženje.** `getExtensionOptions` koristi `currentHourStartMs` kao „sada“: rezervisani kraj je ceo sat, pa je provera prekoračenja na nivou sata tačna. `extend` ponavlja iste provere sa `Date.now()`, menja `reservedEnd` i briše `endReminderSentAt`. Konflikt sa rezervacijom koja u istom trenutku uzima taj sat serijalizuje OCC, jer obe transakcije čitaju isti opseg `by_equipment_and_reservedStart`.
- **Vraćanje.** Korak 1 zove `verifyReturnPlace` (vlasništvo, Aktivno, kod mesta, radno vreme). Korak 2 čuva kompresovane fotografije samo lokalno. Na potvrdu klijent ponovo zove `verifyReturnPlace`, pa za svaku fotografiju `generatePhotoUploadUrl` i `POST` sa `Content-Type: image/jpeg`, pa `completeReturn`, koji deduplikuje `photoIds` uz očuvanje redosleda pre provere broja, ponavlja sve provere (strogo po vremenu potvrde: 20:00:00 se odbija), sekvencijalno proverava svaku fotografiju u `_storage` i zove `finalizeRental(now)`. Posle toga `reevaluateEquipment` šalje `pickup_available` sledećoj rezervaciji kojoj je prozor otvoren.
- **Prijava problema.** Klijent kompresuje fotografiju (i iz galerije), proverava vezu, šalje je i zove `reportProblem`, koji proverava opis i fotografiju i upisuje prijavu u stanju Nova sa `equipmentId` i `rentalId`.
- **Podsetnik o kraju.** Korak 3 `runTick` čita `by_state_and_reservedEnd` (Aktivno, `now < reservedEnd <= now + 1 h`, najviše 100), poziva `endReminderDue`, za svaki red računa `evaluateExtension` za tekst, zove `notify(end_reminder)` i upisuje `endReminderSentAt` u istoj transakciji.

### Obrada grešaka

- Poslovno odbijanje baca `appError("CONFLICT", message, { reason })`; `AppErrorData` ima opciono polje `reason` (string), da klijent bira akcije (zamena i otkazivanje kod `predecessor_late`, „Skeniraj ponovo“ inače) bez poređenja teksta. Postojeći pozivi ostaju nepromenjeni.
- Neispravna fotografija u `completeReturn` i `reportProblem` briše blob preko `validatePhotoStorage` i vraća `{ status: "invalid_upload", message }` sa porukom iz zajedničke provere (JPG/PNG, najviše 5 MB) — ne baca izuzetak jer bi bacanje u Convex mutaciji poništilo brisanje bloba (isti obrazac kao `equipment.ts`).
- Klijent: svaka S5 mutacija ide kroz `useGuardedMutation`; slanje fotografije prvo proverava `isClientConnected` i grešku mreže tretira kao offline. U toku vraćanja i offline i greška slanja daju „Vraćanje nije zabeleženo, obračun teče dalje.“, a fotografije ostaju za ponovni pokušaj. Fotografija poslata pre neuspele mutacije ostaje kao siroče u storage-u (čišćenje u S9).
- Motor: korak 3 nema korisničke greške; red se proverava po stanju i pečatu, pa ponovljen tick ne šalje dva podsetnika.

## Implementacione odluke

- **Šema.** Bez izmena: `actualStart`, `actualEnd`, `amount`, `returnPhotoIds`, `endReminderSentAt`, `paymentStatus`, `paymentMethod`, `paidAt`, `problemReports` i indeksi `by_equipment_and_state`, `by_equipment_and_reservedStart`, `by_state_and_reservedEnd`, `by_user_and_state_and_reservedStart`, `equipment.by_qrCode`, `pickupPoints.by_qrCode` pokrivaju sva čitanja.
- **QR sadržaj** je u šemi i seed-u: `bumerang:eq:<random>` za primerak i `bumerang:place:<code>` za mesto. Kod mesta skeniran pri preuzimanju je `wrong_code`; kod primerka skeniran pri vraćanju je `wrong_place`; sve ostalo što nije u bazi je `unknown_code`.
- **Granice** (poluotvoreni intervali): preuzimanje u `[pickupWindowStart(reservedStart), reservedEnd)`; vraćanje u `[08:00, 20:00)` radnim danom, po vremenu potvrde; podsetnik u `[reservedEnd − 1 h, reservedEnd)`.
- **Rano preuzimanje** počinje obračun od `actualStart`, a zauzetost ostaje `[reservedStart, reservedEnd)`.
- **Poruke** (`rentalLifecycle`):
  - preuzimanje: „Ova rezervacija više nije za preuzimanje.“, „Preuzimanje je moguće od HH:MM.“, „Termin je završen. Preuzimanje više nije moguće.“, „Oprema trenutno nije dostupna za preuzimanje.“, „Oprema kasni sa vraćanjem.“ (opis: „Prethodni korisnik još nije vratio opremu. Rezervacija važi dok traje tvoj termin.“), „Oprema je zauzeta do HH:MM.“, „Ovaj QR kod ne pripada opremi iz rezervacije.“, „QR kod nije prepoznat.“
  - vraćanje: „Ovo iznajmljivanje više nije aktivno.“, „Mesto je zatvoreno. Vraćanje je moguće od {danas|sutra|<dan>} u 08:00.“, „Skeniraj kod mesta za preuzimanje i vraćanje.“, „QR kod nije prepoznat.“, „Fotografija je obavezna.“, „Možeš da priložiš najviše 3 fotografije.“
  - produženje: „Sat HH–HH je zauzet, pa je produženje moguće najviše do HH:00.“, „Produženje nije moguće posle 20:00.“, „Sledeći sat je zauzet, pa produženje nije moguće.“, „Iznajmljivanje je u prekoračenju, pa produženje nije moguće.“, „Produženje nije moguće dok ne vratiš opremu sa kojom kasniš.“, „Oprema više nije dostupna, pa produženje nije moguće.“
  - klijent: „Za skeniranje je potrebna dozvola za kameru.“, „Za vraćanje je potrebna dozvola za kameru.“, „Za fotografiju je potrebna dozvola za kameru.“, „Vraćanje nije zabeleženo, obračun teče dalje.“
- **Šabloni obaveštenja** (`notificationContent`, obraćanje sa „ti“):
  - `rental_started`: „Iznajmljivanje je počelo“ / „{naziv} je kod tebe od HH:MM. Rezervisani kraj je HH:MM.“
  - `end_reminder`: „Još sat vremena“ / „{naziv} vraćaš do HH:MM na mesto za preuzimanje i vraćanje.“ + „ Možeš da produžiš do HH:00.“ kad je produženje moguće.
  - `rental_completed`: „Iznajmljivanje je završeno“ / „{naziv} · HH:MM–HH:MM · {trajanje}. Iznos: {iznos}.“; za 0 din „Iznos: 0 din, nemaš šta da platiš.“
- **Cilj obaveštenja.** `rental_started` i `end_reminder` vode na `{ kind: "active", rentalId }` dok je stavka Aktivno; `rental_completed` i sve u stanju istorije na `{ kind: "history" }`. Mobilna aplikacija za `active` otvara `aktivno/[id]`.
- **`getActive` / `listActive`** vraćaju i naziv mesta za preuzimanje i vraćanje (podrazumevano „Mesto za preuzimanje i vraćanje“). Tuđe ili neaktivno iznajmljivanje: `getActive` vraća `null`, a ekran prikazuje da iznajmljivanje više nije aktivno i vodi na tab Aktivno.
- **`getExtensionOptions`** vraća za svaku opciju `end`, `addedHours` i `addedEstimate = calculateAmount(pricePerHour, addedHours × 60)`.
- **`completeReturn`** vraća `{ status: "ok", amount, minutes, actualStart, actualEnd, pricePerHour, photoCount, paymentStatus, releasedRestOfTerm, equipmentName }` ili `{ status: "invalid_upload", message }` (`releasedRestOfTerm` kad je `actualEnd < reservedEnd`).
- **`reportProblem`**: opis se skraćuje sa krajeva, 10–300 znakova (`problemDescriptionError` u `validation`); greške opisa bacaju `CONFLICT` (`field: "description"`, `reason: "invalid_description"`); vraća `{ status: "ok", reportId }` ili `{ status: "invalid_upload", message }`; samo za stanje Aktivno u S5; upis `status: new`, bez `previousRentalId`.
- **Provera fotografija.** `photoFileError` u `lib/validation.ts` i `validatePhotoStorage` u `lib/uploads.ts` (generalizovano iz `validateEquipmentPhotoStorage`) proveravaju fotografije za opremu, vraćanje i prijavu (iste granice: `image/jpeg` ili `image/png`, najviše 5 MB). Poruke ostaju iste za opremu.
- **`clock.now`** traži prijavljenog korisnika i ne upisuje ništa. ADR 0001 u posledicama beleži da klijent dobija vreme servera preko ove mutacije.
- **`dev.shiftRental`** za stavku u stanju Aktivno postavlja `reservedStart = now + startOffsetMinutes`, `reservedEnd = reservedStart + durationMinutes`, `actualStart = reservedStart` i briše `endReminderSentAt`; traži stavku po broju među Rezervisano i Aktivno.
- **Kompresija** (spike): najviše 1600 px po dužoj strani pri dekodiranju (`ImageManipulator.manipulate(uri, { maxWidth: 1600, maxHeight: 1600 })`), JPEG kvalitet 0,7 (`SaveFormat.JPEG`); `manipulateAsync` se ne koristi (deprecated). Slanje: `fetch(uri).blob()` i `POST` na URL iz `generatePhotoUploadUrl`.
- **Kamera.** QR se skenira u aplikaciji (`CameraView`, `barcodeScannerSettings={{ barcodeTypes: ['qr'] }}`, `onBarcodeScanned` sa bravom u ref-u, kamera aktivna samo dok je ekran fokusiran). Fotografije za vraćanje: `launchCameraAsync({ mediaTypes: ['images'] })`. Prijava: i `launchImageLibraryAsync({ mediaTypes: ['images'] })`.
- **Paketi.** `expo-camera`, `expo-image-picker`, `expo-image-manipulator` preko `bunx expo install` i `@internationalized/number` (`^3.6.10`, eksplicitna zavisnost za `NumberValue`) u `apps/mobile/package.json`; config pluginovi u `app.json` sa srpskim tekstovima dozvola (`cameraPermission`, `photosPermission`, mikrofon isključen, `recordAudioAndroid: false`). Expo Go ih ignoriše; važe u development buildu (S9).
- **Mobilne rute.** `rezervacije/[id]/preuzimanje` (modal preko celog ekrana), `aktivno/[id]`, `aktivno/[id]/produzenje` (`formSheet`), `aktivno/[id]/vracanje` (jedna ruta, tri koraka, korak 3 bez gesta za povratak), `aktivno/[id]/prijava`; svaka izvozi `ErrorBoundary` preko `RouteErrorView`; tab `(tabs)/aktivno` prikazuje pravi ekran. Stack ekrani sa `ScrollView` imaju `contentInsetAdjustmentBehavior="automatic"` (iOS 26 header).
- **Mobilni UI** (HeroUI Native, po heroui-pro-design-taste; podrazumevane veličine, semantičke boje, jedno primarno dugme po ekranu, ostala `outline`, `ghost` ili `danger-soft`):
  - Detalj rezervacije: primarno „Skeniraj QR i preuzmi“ na posebnom redu; pre prozora `isDisabled` i opis „Preuzimanje je moguće od HH:MM.“
  - Skener: `CameraView` preko celog ekrana sa okvirom i jednim redom uputstva; po skenu plutajuća traka na dnu sa „Kod prepoznat“, „Potvrdi preuzimanje“ i `ghost` „Skeniraj ponovo“; greška kao `Alert` (`danger`, `warning` za kašnjenje) u istoj traci; bez dozvole `EmptyState` sa dugmetom; uspeh: toast i prelazak na Aktivno.
  - Aktivno: `EmptyState` za nula; lista `Card` za dva i više; detalj sa naslovom, „Rezervisano HH:MM–HH:MM · N din/h“ (`muted`), jednim `Chip` (U toku `success` / Kasni `danger`, `soft`), `Alert` `danger` u prekoračenju, dve pilule `bg-surface-secondary` (Trajanje, Trenutni iznos kao `NumberValue` sa sufiksom „ din“), jedan red objašnjenja, `ListGroup` (Preuzeto, Rezervisan kraj), primarno „Vrati opremu“, ispod `outline` „Produži“ (ne u prekoračenju) i `ghost` „Prijavi problem“.
  - Produženje: `RadioButtonGroup` sa „HH:00“ i opisom „+N h · +X din procena“; `Alert` za zauzet sat ili blokadu; primarno „Produži do HH:00“ i `ghost` „Odustani“.
  - Vraćanje: naslov „Vraćanje“ i `muted` „Korak N od 3“ (bez `Stepper`, da se ne duplira); korak 2 mreža do 3 `Card` pločice sa slikom i dugmetom za uklanjanje samo sa ikonom i `accessibilityLabel` „Ukloni fotografiju N“ (HeroUI Native nema `Tooltip`), pločica „Snimi“, brojač „N od najviše 3“, napomena o galeriji, primarno „Potvrdi vraćanje“ (`isDisabled` uz `Spinner` i „Šaljem fotografije N/M…“); korak 3 `Chip`-ovi stanja i plaćanja, „Ukupno za plaćanje“ kao `NumberValue`, obračun u `muted`, `ListGroup` (Oprema, Vreme, Sačuvane fotografije), „Ostatak termina je oslobođen.“ kad važi, „Platiti možeš kasnije iz istorije.“ i primarno „Gotovo“.
  - Prijava: `TextArea` „Opis problema“ sa brojačem i porukom polja, dva `outline` dugmeta „Snimi kamerom“ i „Izaberi iz galerije“, pregled slike sa uklanjanjem, „JPG ili PNG, do 5 MB“, napomena o statusu opreme, primarno „Pošalji prijavu“; uspeh: toast „Prijava je poslata.“
  - Sve komponente su iz `heroui-native` / `heroui-native-pro`, uključujući `NumberValue` (stilizovan preko `classNames.value` i `<NumberValue.Suffix>`) i `RadioButtonGroup`.
- **Admin štampa QR koda mesta.** Nova stranica pod Opremom (`/oprema/mesto/qr`, veza „QR kod mesta“ u zaglavlju liste opreme) koristi `QrCodeSvg` i izgled štampe nalepnice; čita `pickupPoints.get`.
- **Dokumentacija.** ADR 0001 beleži `rentalLifecycle` i `clock.now`; ADR 0003 navodi S5 mutacije i slanje fotografija kroz isti gate; `CONTEXT.md` sadrži S5 pojmove; `CLAUDE.md` pokazuje na ovaj spec i spike belešku.

## Testing decisions

Dobar test ide kroz interfejs modula: čiste funkcije sa eksplicitnim `now`, a Convex sloj kroz javne funkcije i `runTick(ctx, fakeNow)` u convex-test, kao `reservations.test.ts`, `timeEngine.test.ts` i `adminRentals.test.ts`.

- **`rentalLifecycle` (vitest, čisto).** Prozor: minut pre otvaranja, odsecanje na 08:00, tačno `reservedEnd`; redosled provera (prerano pre pogrešnog koda); `busy_until` za tuđu rezervaciju u toku i za tuđe aktivno pre kraja; `predecessor_late` posle tuđeg `reservedEnd`; `equipment_unavailable`. Vraćanje: 19:59:59 prolazi, 20:00:00 i 07:59 odbijeni, petak 20:00 daje ponedeljak 08:00, vikend; pogrešan i nepoznat kod; 0 i 4 fotografije. Produženje: zauzet sat usred niza daje `maxEnd` i `notice`, zauzet prvi sat, kraj 20:00, prekoračenje, kašnjenje sa drugom opremom, oprema na održavanju, rano preuzeta stavka (zauzetost tuđe stavke posle kraja). `endReminderDue`: pre, u i posle prozora; preuzimanje u poslednjem satu; pečat. Hvata greške u pravilima vremena i porukama; ne hvata pogrešna čitanja iz baze.
- **`notificationMessages` (vitest).** Tri nova šablona, sa i bez ponude produženja, 0 din.
- **Convex (convex-test).**
  - `pickup`: uspeh upisuje Aktivno, `actualStart` i jedno obaveštenje; svako odbijanje ostavlja Rezervisano bez obaveštenja i nosi `reason`; tuđa stavka `NOT_FOUND`; rano preuzimanje ne menja `reservedStart`; korisnik koji kasni sa drugom opremom ipak preuzima.
  - `listActive`/`getActive`: samo sopstvena Aktivna, redosled.
  - `getExtensionOptions`/`extend`: opcije do zauzetog sata; `extend` na zauzet sat odbijen; uspeh pomera kraj i briše `endReminderSentAt`; cena ostaje.
  - `verifyReturnPlace`/`completeReturn`: 190 min × 300 din = 950 din, Završeno, Neplaćeno, fotografije upisane; 0 din daje Plaćeno/`none`; bez fotografije i van radnog vremena odbijeno, stanje Aktivno; pogrešan tip ili prevelik upload vraća `invalid_upload` uz obrisan blob; duplirani `photoIds` se deduplikuju; posle ranog vraćanja sledeća rezervacija sa otvorenim prozorom dobija `pickup_available`.
  - `reportProblem`: 9 i 301 znak odbijeni; prijava Nova sa `rentalId`, status opreme nepromenjen; samo za Aktivno; neispravan upload vraća `invalid_upload` uz obrisan blob.
  - `pickupPoints.get`: `requireAdmin` autorizacija (`FORBIDDEN`/`UNAUTHENTICATED`) i `null` kad mesto ne postoji (`rentals.test.ts`).
  - `runTick` korak 3: podsetnik jednom, ne pre `reservedEnd − 1 h`, ne za preuzimanje u poslednjem satu, ponovo posle produženja; tekst sa i bez ponude produženja.
  - `notifications.list`: cilj `active` dok je Aktivno, `history` posle vraćanja.
  - `shiftRental` nad aktivnom stavkom.
  Hvata greške u čitanjima, transakcijama i vlasništvu; ne hvata kameru ni stvarno slanje fotografija.
- **Admin.** Playwright `look` verifikacija (`pickup-point-qr`, 1280 px i 375 px) za `/` i `/oprema/mesto/qr`, `typecheck` i `lint`.
- **Mobilno.** `bun run typecheck`, `lint`, `expo export` za iOS i web; Lucy `inspect` nad S5 ekranima i formama.
- **Ručni kontrolni spisak na uređaju (Expo Go, iPhone), ceo Tok 1, koraci 5–12:** dev backend je već gurnut preko `npx convex dev --once`; `dev:shiftRental` otvara prozor seedovane rezervacije; skeniranje nalepnice iz admin štampe; Aktivno sa iznosom koji raste; `shiftRental` nad aktivnom stavkom na 50 minuta pre kraja daje podsetnik; produženje; vraćanje sa odštampanim QR kodom mesta i dve fotografije; fotografije, vreme i iznos vidljivi u W12; prijava problema vidljiva u W12 i u brojačima W1 i W6.

## Van opsega

- Prijava problema iz rezervacije pre preuzimanja (kamera, prozor za preuzimanje, veza sa prethodnim iznajmljivanjem), lista prijava W14 i prijava iz završenog iznajmljivanja (S7).
- Detalj stavke iz istorije sa fotografijama, dugme „Plati“ posle vraćanja i plaćanje (S8).
- Pečat i podsetnici prekoračenja, `predecessor_late`, `predecessor_returned`, obaveštenje ugroženim rezervacijama posle vraćanja, zatvaranje iznajmljivanja W15 (S6).
- Push obaveštenja i development build (S9); dnevno čišćenje siročadi u storage-u (S9).
- Izmene seed-a; demonstracija koristi postojeće rezervacije i `shiftRental`.
- Tolerancija na granici od 20:00 između skeniranja koda mesta i potvrde vraćanja.
