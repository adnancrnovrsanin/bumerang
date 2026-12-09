# Prekoračenje, obaveštenja ugroženim rezervacijama i zatvaranje iznajmljivanja (S6)

Datum: 2026-12-09
Status: implementirano (spojeno na `master` zaključno sa `f73d7bc`)

## Problem

Posle S5 sistem prepoznaje prekoračenje samo kad ga neko gleda. Blokade (nova rezervacija, produženje), napomene u M7–M10 i kolone W11/W12 izvode prekoračenje iz rezervisanog kraja, ali niko ne upisuje pečat `overdueSince`. Zato brojač prekoračenja na W1 broji samo seedovanu stavku. Korisnik koji kasni ne dobija nikakvo obaveštenje ni podsetnik. Korisnik čiju rezervaciju kašnjenje ugrožava saznaje za to tek kad otvori listu rezervacija ili pokuša da preuzme opremu, a kad prethodnik vrati opremu, niko mu to ne javlja.

Administrator nema izlaz za opremu koja se ne vraća (izgubljena ili ukradena): iznajmljivanje ostaje Aktivno zauvek, iznos raste bez kraja, a sledeći korisnici dobijaju „Preuzimanje je moguće“ za opremu koje možda nema (pretp. 37). Nijedna mutacija još ne menja status opreme, pa ni otkazivanje zbog povlačenja opreme ne postoji.

## Rešenje

Vremenski motor dobija dva koraka. Kad aktivno iznajmljivanje pređe rezervisani kraj, motor upisuje pečat prekoračenja i korisniku šalje obaveštenje, i kad je to 20:00. Posle toga, radnim danom od 08:00 do 20:00, šalje podsetnik na svakih 30 minuta kašnjenja, sa trajanjem kašnjenja i trenutnim iznosom. Posle noći ili vikenda stiže jedan podsetnik, u 08:00.

Korisnici ugroženih rezervacija (iste opreme, od rezervisanog kraja do kraja sledećeg radnog dana) dobijaju upozorenje „Oprema kasni sa vraćanjem“ sa ponudom zamene ili otkazivanja. Upozorenje stiže odmah u trenutku prekoračenja i pri novoj rezervaciji. Rezervacije koje u horizont uđu kasnije (oprema kasni više dana) dobijaju ga u radno vreme, najkasnije kad im se otvori prozor za preuzimanje. Kad prethodnik vrati opremu ili administrator zatvori iznajmljivanje sa statusom Dostupna, upozoreni korisnici dobijaju „Oprema je vraćena“. Ako im je prozor za preuzimanje već otvoren, isto obaveštenje kaže i da je preuzimanje moguće.

Administrator na detalju iznajmljivanja u prekoračenju (W12) bira „Zatvori iznajmljivanje“ (W15). Upisuje napomenu koju vidi i korisnik, bira status opreme posle zatvaranja i pre potvrde vidi koliko će rezervacija biti otkazano i konačan iznos. Sistem u jednom koraku menja status opreme (istorija, otkazivanje rezervacija i obaveštenja, ili kontrola pri povratku u Dostupna), zatvara iznajmljivanje sa obračunom do tog trenutka i obaveštava korisnika.

Mobilna aplikacija se ne menja: nova obaveštenja ulaze u postojeću listu, a dodir vodi po stanju stavke.

## Korisničke priče

### Prekoračenje (korisnik koji kasni)

1. Kao korisnik, kad prođe rezervisani kraj, a opremu nisam vratio, dobijam obaveštenje „Rezervisani kraj je prošao“ koje kaže do kada je trebalo da vratim opremu, da obračun teče i da do vraćanja nema novih rezervacija ni produženja.
2. Kao korisnik čiji je rezervisani kraj 20:00, to obaveštenje dobijam u 20:00, sa rečenicom od kada je vraćanje ponovo moguće.
3. Kao korisnik koji kasni, radnim danom od 08:00 do 20:00 na svakih 30 minuta od rezervisanog kraja dobijam podsetnik „Kasniš sa vraćanjem“ sa trajanjem kašnjenja i trenutnim iznosom.
4. Kao korisnik koji kasni, van radnog vremena ne dobijam podsetnike, a posle noći ili vikenda dobijam jedan podsetnik u 08:00, ne više njih odjednom.
5. Kao korisnik, posle vraćanja ili zatvaranja više ne dobijam podsetnike o kašnjenju.
6. Kao korisnik, dodir na obaveštenje o kašnjenju otvara aktivno iznajmljivanje dok je Aktivno, a posle toga Istoriju.

### Ugrožene rezervacije (sledeći korisnici)

7. Kao korisnik sa rezervacijom iste opreme danas ili sledećeg radnog dana posle tuđeg rezervisanog kraja, u trenutku prekoračenja dobijam „Oprema kasni sa vraćanjem“ sa nazivom opreme i mojim terminom i ponudom zamene ili otkazivanja.
8. Kao korisnik sa kasnijom rezervacijom, upozorenje dobijam u radno vreme kad moja rezervacija uđe u „danas ili sledeći radni dan“ (npr. u ponedeljak u 08:00 za utorak), a najkasnije kad mi se otvori prozor za preuzimanje, umesto obaveštenja da je preuzimanje moguće.
9. Kao korisnik koji pravi rezervaciju na opremi koja trenutno kasni kod drugog, a termin mi je ugrožen, upozorenje dobijam odmah posle potvrde.
10. Kao korisnik, za jednu rezervaciju dobijam upozorenje o kašnjenju najviše jednom.
11. Kao korisnik koji je zamenio primerak, upozorenja se za novi primerak računaju ispočetka, a za stari više ne stižu.
12. Kao upozoreni korisnik, kad prethodnik vrati opremu, dobijam „Oprema je vraćena“ i da moja rezervacija važi.
13. Kao upozoreni korisnik kome je prozor za preuzimanje već otvoren, kad prethodnik vrati opremu, dobijam jedno obaveštenje koje kaže i da je preuzimanje moguće, a ne dva.
14. Kao upozoreni korisnik, kad administrator zatvori iznajmljivanje prethodnika sa statusom Dostupna, dobijam isto obaveštenje „Oprema je vraćena“.
15. Kao korisnik, dodir na upozorenje ili na „Oprema je vraćena“ otvara detalj rezervacije, gde su zamena i otkazivanje.

### Zatvaranje iznajmljivanja (W15)

16. Kao administrator, na detalju aktivnog iznajmljivanja u prekoračenju vidim dugme „Zatvori iznajmljivanje“; za iznajmljivanje koje nije prekoračilo kraj ili nije Aktivno ga ne vidim.
17. Kao administrator, dugme otvara prozor sa opremom, korisnikom i trajanjem kašnjenja i objašnjenjem šta zatvaranje radi.
18. Kao administrator, upisujem napomenu koju vidi i korisnik, sa brojačem znakova; napomena kraća od 5 ili duža od 200 znakova (posle skraćivanja razmaka) daje poruku i iznajmljivanje se ne zatvara.
19. Kao administrator, biram status opreme posle zatvaranja: Dostupna (oprema je ipak stigla na fakultet), Na održavanju ili Isključena (oprema nije na fakultetu); nijedan nije unapred izabran i zatvaranje nije moguće bez izbora.
20. Kao administrator, kad izabrani status povlači otkazivanje, pre potvrde vidim „Biće otkazana N rezervacija“ sa do 5 rezervacija (korisnik, dan, termin) i brojem ostalih; inače vidim da se nijedna rezervacija ne otkazuje.
21. Kao administrator, pre potvrde vidim konačan iznos koji se osvežava svakog minuta.
22. Kao administrator, posle potvrde iznajmljivanje je Zatvoreno sa stvarnim krajem po vremenu servera, konačnim iznosom po istoj formuli kao pri vraćanju, statusom plaćanja Neplaćeno (Plaćeno kad je iznos 0 din), mojom napomenom i mojim imenom, bez fotografija.
23. Kao administrator, kad se izabrani status razlikuje od trenutnog, sistem menja status opreme i upisuje promenu u istoriju statusa sa napomenom kao razlogom.
24. Kao administrator, pri izboru Na održavanju ili Isključena sve rezervacije te opreme u stanju Rezervisano, i one čiji je termin počeo, prelaze u Otkazano, a svaki korisnik dobija obaveštenje.
25. Kao administrator, kad oprema iz Na održavanju ili Isključena zatvaranjem prelazi u Dostupna, sistem upisuje i kontrolu sa ishodom ispravna.
26. Kao administrator, posle zatvaranja ostajem na detalju i vidim stanje Zatvoreno, napomenu, ko je zatvorio i konačan iznos, uz potvrdu „Iznajmljivanje je zatvoreno.“ i broj otkazanih rezervacija.
27. Kao administrator, kad odustanem, iznajmljivanje ostaje Aktivno i ništa se ne menja.
28. Kao administrator, kad korisnik vrati opremu dok je prozor otvoren, vidim da iznajmljivanje više nije aktivno i zatvaranje nije moguće; isto važi kad dva administratora zatvaraju istovremeno.
29. Kao administrator bez veze sa serverom, vidim „Nema veze sa serverom. Akcija nije izvršena.“, a napomena i izbor ostaju.
30. Kao korisnik čije je iznajmljivanje zatvoreno, dobijam „Administrator je zatvorio iznajmljivanje“ sa vremenom, trajanjem, napomenom i iznosom; dodir otvara Istoriju.
31. Kao korisnik čija je rezervacija otkazana zbog zatvaranja, dobijam „Rezervacija je otkazana“ sa razlogom da je oprema poslata na održavanje ili isključena iz upotrebe.

### Pregled za administratora

32. Kao administrator, brojač iznajmljivanja u prekoračenju na W1 i u navigaciji broji svako aktivno iznajmljivanje najkasnije minut posle njegovog rezervisanog kraja.
33. Kao administrator, na W12 uz svaku ugroženu rezervaciju vidim „Upozorenje poslato HH:MM“ ili „Još nije upozoren“.

### Podrška za demonstraciju

34. Kao razvojni tim, `shiftRental` nad aktivnom stavkom briše pečat i podsetnike prekoračenja, da bismo prekoračenje prikazali ponovo.

## Arhitektura

Arhitektura sledi ADR 0001 (čisti domenski moduli, upiti bez `Date.now()`), ADR 0003 (klijentski offline gate) i ADR 0004 (cron na svaki minut sa pečatima; mutacije koje menjaju ko drži primerak zovu `reevaluateEquipment`). Izabran je pristup u kojem `reevaluateEquipment` postaje jedino mesto koje za jedan primerak odlučuje ko treba šta da sazna. Odbijeni su poseban modul obaveštenja o prethodniku, sa više mesta poziva koja se lako zaborave, i obaveštenja isključivo iz tick-a, koja ne mogu čisto da spoje „vraćena“ i „preuzimanje je moguće“.

### Moduli

1. **Čist modul `rentalTimeline`** (proširenje):
   - `equipmentNoticesDue({ reserved, activeRental, now, todayStartMs })` vraća listu `{ rental, kind }`, a `kind` je jedno od `pickup_available`, `predecessor_late`, `predecessor_returned`, `predecessor_returned_pickup`, sortirano po početku termina. Pravila:
     - `predecessor_late`: aktivno iznajmljivanje tog primerka je u prekoračenju (`overdueSince` ili `reservedEnd <= now`), rezervacija je Rezervisano, nema `lateWarnedAt` i ili je ugrožena (`findEndangeredReservations(activeRental, reserved, todayStartMs)`) ili joj je prozor za preuzimanje otvoren;
     - `predecessor_returned`: nema aktivnog iznajmljivanja, rezervacija ima `lateWarnedAt`, nema `predecessorReturnedNotifiedAt` i `now < reservedEnd`;
     - `predecessor_returned_pickup`: kao prethodno, uz otvoren prozor, slobodnu opremu (`isEquipmentFreeNow`) i bez `pickupNotifiedAt`; zamenjuje i `predecessor_returned` i `pickup_available` za tu rezervaciju;
     - `pickup_available`: postojeće pravilo `pickupNotificationsDue`, osim za rezervacije koje su već dobile spojenu varijantu.
   - `overdueNoticeDue(rental, now)` vraća `"first" | "reminder" | null`:
     - `"first"`: Aktivno, `reservedEnd <= now`, bez `overdueSince`;
     - `"reminder"`: Aktivno sa `overdueSince`, `now` je radnim danom u `[08:00, 20:00)`, a početak tekućeg koraka `overdueSince + k·30 min` (najveći `k ≥ 1` sa početkom `<= now`) je posle `lastOverdueReminderAt`;
     - inače `null`.

     Koraci su fiksni od rezervisanog kraja; propušteni koraci se ne nadoknađuju pojedinačno, pa posle pauze stiže jedan podsetnik.
2. **Čist modul `rentalLifecycle`** (proširenje): `closeDecision({ rental, note, now })` vraća `{ ok: true, note }` sa skraćenom napomenom ili `{ ok: false, reason, message, field? }`. Razlozi su `not_active`, `not_overdue` i `invalid_note`.
3. **Čist modul `validation`**: `statusReasonError(text)` za ogr. 12 (5–200 znakova posle skraćivanja). Koriste ga napomena zatvaranja i, u S7, razlog promene statusa.
4. **Čist modul `notificationMessages`**: šabloni `overdue` (prvo i podsetnik), `predecessor_late`, `predecessor_returned` (sa i bez preuzimanja), `reservation_cancelled` / `equipment_withdrawn` i `rental_closed`. `NotificationContentParams` dobija `overdueKind`, `overdueMinutes`, `currentAmount`, `withdrawnTo`, `note` i `pickupNow`.
5. **Vremenski motor `timeEngine`**:
   - `reevaluateEquipment(ctx, equipmentId, now)` pored postojećih čitanja:
     - kad aktivno iznajmljivanje kasni, čita stavke po `by_equipment_and_reservedStart` u `[activeRental.reservedEnd, endOfNextWorkingDay(belgradeDayStart(now)))`, rastuće, ograničeno na 50;
     - kad aktivnog nema, čita stavke sa početkom `>= now − 12 h` (termin u toku ili budući), rastuće, ograničeno na 50, da nađe one sa `lateWarnedAt`.

     Indeks ne filtrira po stanju, pa se u ograničenje od 50 računaju i otkazane i istekle stavke; Rezervisane se izdvajaju posle čitanja. Spaja čitanja bez duplikata, zove `equipmentNoticesDue`, šalje obaveštenja preko `notify` i upisuje pečate (`lateWarnedAt`, `predecessorReturnedNotifiedAt`, `pickupNotifiedAt`). Za opremu čiji status nije Dostupna i dalje ne šalje ništa; povučenu opremu rešava `changeEquipmentStatus` otkazivanjem. Vraća `{ pickupNotified, lateWarned, returnedNotified }`, a postojeći pozivi koji su koristili broj prelaze na `pickupNotified`.
   - `runTick(ctx, now)` dobija dva koraka posle koraka 3:
     - **Korak 4, pečat prekoračenja:** `by_state_and_reservedEnd` (Aktivno, `reservedEnd <= now`, opadajuće, najviše 100). Za red sa `overdueNoticeDue = "first"` upisuje `overdueSince = reservedEnd` i `lastOverdueReminderAt = now`, šalje `overdue` (prvo) i zove `reevaluateEquipment`. Radi u svako doba.
     - **Korak 5, podsetnici i horizont:** samo radnim danom u `[08:00, 20:00)`. Čita `by_state_and_overdueSince` (Aktivno, `overdueSince > 0`, najviše 100). Za red sa `overdueNoticeDue = "reminder"` šalje podsetnik i upisuje `lastOverdueReminderAt = now`. Za svaki različit primerak zove `reevaluateEquipment`, što upozorava rezervacije koje su upravo ušle u horizont.
     - Rezultat dobija `overdueStamped`, `overdueReminders`, `lateWarned` i `returnedNotified`.
6. **Pomoćnik `changeEquipmentStatus`** (`convex/lib/equipmentStatus`): `changeEquipmentStatus(ctx, { equipment, toStatus, reason, adminId, now, rentalId? })` vraća `{ changed, cancelledCount }`. Pravila promene statusa opreme (pretp. 30, 32, 34):
   - isti status: ništa;
   - inače patch statusa i red u `equipmentStatusChanges` (`fromStatus`, `toStatus`, `reason`, `adminId`, `rentalId`);
   - iz Dostupna u Na održavanju ili Isključena: sve Rezervisane stavke primerka (`by_equipment_and_state`, ograničeno na 300) prelaze u `cancelled` sa `cancelReason: "equipment_withdrawn"`, a za svaku ide `notify(reservation_cancelled, { withdrawnTo })`;
   - iz Na održavanju ili Isključena u Dostupna: red u `inspections` sa ishodom `ok` i napomenom jednakom razlogu, `lastInspectionAt = now`, novi `inspectionDueAt`;
   - između Na održavanju i Isključena: samo istorija.

   S7 (W9) koristi ovaj pomoćnik bez izmena.
7. **`finalizeRental`** dobija granu `{ kind: "close", note, closedBy }`. Upisuje `state: "closed"`, `actualEnd`, `amount`, `closeNote`, `closedBy` i status plaćanja kao kod vraćanja (Neplaćeno; 0 din daje Plaćeno / `none` / `paidAt`), bez `returnPhotoIds`; šalje `rental_closed` i zove `reevaluateEquipment`. Grana `return` se ne menja. Sažetak za zatvaranje ima `photoCount: 0`.
8. **Admin adapter `adminRentalClose`** (novi, sve sa `requireAdmin`; `adminRentals` ostaje samo za čitanje):
   - upit `getClosePreview({ rentalId })`;
   - mutacija `close({ rentalId, note, equipmentStatus })`.
9. **Proširenja postojećih adaptera:**
   - `reservations.swapEquipment` briše `lateWarnedAt` i `predecessorReturnedNotifiedAt`;
   - `adminRentals.getDetail` dodaje `lateWarnedAt` na svaku ugroženu rezervaciju;
   - `dev.shiftRental` nad aktivnom stavkom briše `overdueSince` i `lastOverdueReminderAt`.
10. **Admin UI:** dugme u zaglavlju W12, modal W15 (`rental-close-dialog`) i red upozorenja u panelu ugroženih rezervacija.

### Tok podataka

- **Prekoračenje.** Korak 4 u istoj transakciji upisuje pečat, šalje obaveštenje korisniku i upozorava ugrožene rezervacije preko `reevaluateEquipment`. Pečat je `reservedEnd`, pa W1, W11 i „kasni od“ pokazuju tačno vreme i kad tick kasni. Produženje u prekoračenju nije moguće, pa se `reservedEnd` posle pečata ne menja.
- **Ugrožene rezervacije.** Horizont je „do kraja sledećeg radnog dana“ od današnjeg beogradskog dana, isto pravilo kao W11 i W12 (`findEndangeredReservations`). Odmah stižu upozorenja na trenutak prekoračenja (korak 4) i na nove rezervacije (`create` zove `reevaluateEquipment`). Novi ulasci u horizont stižu u radno vreme preko koraka 5. Rezervacija koja uđe u horizont noću dobija upozorenje u 08:00 ili pri prvoj mutaciji nad tim primerkom (npr. tuđe otkazivanje).
- **Vraćanje i zatvaranje sa statusom Dostupna.** `finalizeRental` zove `reevaluateEquipment` posle upisa Završeno ili Zatvoreno, pa aktivnog iznajmljivanja više nema. Upozorene rezervacije dobijaju `predecessor_returned`, ili spojenu varijantu kad im je prozor otvoren, a ostale rezervacije sa otvorenim prozorom `pickup_available`, sve u istoj transakciji.
- **Zatvaranje.** Mutacija `close` čita stavku i opremu, zove `closeDecision(Date.now())`, zatim `changeEquipmentStatus` i tek onda `finalizeRental(close)`. Redosled je bitan: otkazivanje i novi status moraju da budu upisani pre nego što `reevaluateEquipment` odluči o obaveštenjima, da korisnici povučene opreme ne dobiju „Preuzimanje je moguće“ ni „Oprema je vraćena“. Sve je jedna Convex transakcija.
- **Pregled zatvaranja.** `getClosePreview` ne čita vreme; klijent računa konačan iznos iz `actualStart`, cene i minutnog sata (`useBelgradeNowMinuteMs`), a vidljivost dugmeta iz `getRentalOverdueInfo`. Server ponavlja proveru prekoračenja po svom vremenu.
- **Konkurentnost.** Vraćanje i zatvaranje iste stavke, dva zatvaranja i tick koji šalje podsetnik serijalizuje Convex OCC; druga transakcija vidi novo stanje i dobija `not_active` ili preskače red po stanju i pečatu.

### Obrada grešaka

- `close` baca `appError("CONFLICT", message, { reason })` za `not_active` i `not_overdue`, a za `invalid_note` i `field: "note"`. Nepoznat ili neispravan `rentalId` daje `NOT_FOUND` („Iznajmljivanje nije pronađeno.“). `equipmentStatus` je validator statusa opreme.
- `getClosePreview` za nepoznat id vraća `null`.
- Modal: `OfflineMutationError` daje postojeću poruku u `Alert`-u unutar modala, uz očuvan unos. `CONFLICT` sa `field: "note"` ide kao greška polja, ostali razlozi kao `Alert`. Kad živi upit pokaže da stavka više nije Aktivno, modal prikazuje „Korisnik je u međuvremenu vratio opremu.“ ili „Iznajmljivanje je već zatvoreno.“ i onemogućava potvrdu. Dok potvrda traje i posle sopstvenog uspešnog zatvaranja to upozorenje se ne prikazuje, da ne bi bljesnulo pre nego što se modal zatvori. Nepoznata stavka (`null`) daje „Iznajmljivanje nije pronađeno.“
- Motor: koraci 4 i 5 nemaju korisničke greške. Svaki red se proverava po stanju i pečatu, pa ponovljen tick ne šalje duplikate. Ostatak preko ograničenja čitanja obrađuje sledeći minut.

## Implementacione odluke

- **Šema:** bez izmena. Polja `overdueSince`, `lastOverdueReminderAt`, `lateWarnedAt`, `predecessorReturnedNotifiedAt`, `closeNote`, `closedBy`, `equipmentStatusChanges.rentalId`, `cancelReason: equipment_withdrawn`, tipovi obaveštenja `overdue`, `predecessor_late`, `predecessor_returned` i `rental_closed` i indeksi `by_state_and_reservedEnd`, `by_state_and_overdueSince`, `by_equipment_and_reservedStart` i `by_equipment_and_state` već postoje.
- **Radno vreme** za podsetnike i korak 5: radni dan (ponedeljak–petak) i `[08:00, 20:00)` po Beogradu, isto pravilo kao kod vraćanja (`nextReturnPossibleAt`).
- **Pečati:** svako upozorenje i svako „vraćena“ najviše jednom po rezervaciji (`lateWarnedAt`, `predecessorReturnedNotifiedAt`). Zamena primerka oba pečata briše. `predecessor_returned` ide samo upozorenim rezervacijama koje su još Rezervisano i čiji kraj nije prošao. Otkazane rezervacije ga ne dobijaju.
- **Šabloni** (obraćanje sa „ti“, naziv opreme umesto tipa, bez roda):
  - `overdue` prvo: „Rezervisani kraj je prošao“ / „{naziv} je trebalo da vratiš do HH:MM. Obračun teče dok ne vratiš opremu, a do tada nema novih rezervacija ni produženja.“ Van radnog vremena dodaje se „ Vraćanje je moguće od {danas|sutra|<dan>} u 08:00.“
  - `overdue` podsetnik: „Kasniš sa vraćanjem“ / „{naziv} · kasniš {trajanje}. Trenutni iznos: {iznos}. Vrati opremu na mesto za preuzimanje i vraćanje.“ Trajanje je `formatDuration` od `overdueSince` do `now`; trenutni iznos je `calculateRentalAmount(pricePerHour, actualStart, now)`.
  - `predecessor_late`: „Oprema kasni sa vraćanjem“ / „{naziv} · {danas|Dan, D. M.} {HH:MM–HH:MM}: prethodni korisnik još nije vratio opremu. Možeš da zameniš primerak ili otkažeš rezervaciju.“
  - `predecessor_returned`: „Oprema je vraćena“ / „{naziv} je ponovo na mestu za preuzimanje. Tvoja rezervacija {danas|Dan, D. M.} {HH:MM–HH:MM} važi.“ Spojena varijanta dodaje „ Preuzimanje je moguće.“ i nosi tip `predecessor_returned`.
  - `reservation_cancelled` / `equipment_withdrawn`: „Rezervacija je otkazana“ / „{naziv} · {Dan, D. M.} · {HH:MM–HH:MM}. Oprema je poslata na održavanje.“ ili „… Oprema je isključena iz upotrebe.“
  - `rental_closed`: „Administrator je zatvorio iznajmljivanje“ / „{naziv} · {HH:MM–HH:MM} · {trajanje}. Napomena: „{napomena}“. Iznos: {iznos}.“; za 0 din „Iznos: 0 din, nemaš šta da platiš.“ Poznat nedostatak: napomena koja se završava tačkom daje „…vraćena.“.“ sa dve tačke.
- **Cilj obaveštenja:** bez izmena u `notifications.list`. Cilj se računa iz stanja stavke: Rezervisano vodi na detalj rezervacije, Aktivno na aktivno, a stanja istorije u Istoriju.
- **`getClosePreview({ rentalId })`** vraća `null` ili:
  - `rental` (`state`, `reservedEnd`, `actualStart`, `pricePerHour`, `overdueSince`);
  - `equipment` (`_id`, `name`, `status`);
  - `user` (ime i prezime; „Nepoznat korisnik“ kad korisnika nema);
  - `reservedToCancel: { total, items }`, gde je `items` prvih 5 Rezervisanih stavki primerka po početku (korisnik, `reservedStart`, `reservedEnd`), a `total` broj do 300.

  Klijent bira tekst po kombinaciji trenutnog i izabranog statusa: otkazivanje se prikazuje samo za prelaz iz Dostupna u Na održavanju ili Isključena.
- **`close({ rentalId, note, equipmentStatus })`** vraća `{ amount, cancelledCount, paymentStatus }`. `note` je string, a `rentalId` string koji se normalizuje na serveru.
- **Pregled W12:**
  - dugme „Zatvori iznajmljivanje“ (`danger`) stoji u zaglavlju uz čipove, samo kad je `getRentalOverdueInfo` aktivan;
  - u panelu ugroženih rezervacija svaki red dobija sekundarni tekst „Upozorenje poslato HH:MM“ (danas) ili „Upozorenje poslato D. M. u HH:MM“, a bez pečata „Još nije upozoren“.
- **Modal W15** (HeroUI `Modal`; `TextArea` sa brojačem „N / 200“, `RadioGroup` sa opisima, `Alert` za pregled, `danger` primarno dugme):
  - naslov „Zatvori iznajmljivanje“, podnaslov „{oprema} · {korisnik} · kasni {trajanje}“;
  - objašnjenje: „Za opremu koja nije vraćena. Obračun ide do sada, stanje postaje Zatvoreno, a plaćanje Neplaćeno.“;
  - polje „Napomena (vidi je i korisnik)“; grupa „Status opreme posle zatvaranja“ bez podrazumevane vrednosti;
  - pregled „Biće otkazana N rezervacija“ (srpska množina) sa listom i „i još N“, ili „Nijedna rezervacija se ne otkazuje.“;
  - „Konačan iznos: X din“;
  - „Odustani“ i „Zatvori iznajmljivanje“, sa `isDisabled` dok status nije izabran, dok mutacija traje ili kad stavka više nije Aktivno; ref sprečava dvostruko slanje;
  - pregled je `warning` samo kad se zaista otkazuje bar jedna rezervacija;
  - posle uspeha toast „Iznajmljivanje je zatvoreno.“ uz „Otkazana 1 rezervacija.“ / „Otkazane N rezervacije.“ / „Otkazano N rezervacija.“ (srpska množina) kad je N > 0; fokus se vraća na naslov detalja;
  - mutacija ide kroz `useGuardedMutation`.
- **Seed:** bez novih scenarija. Par 9004 (Ivana, Rode, aktivno u prekoračenju sa `overdueSince`) i 9005 (Marko, ista oprema, sledeći radni dan) pokazuje upozorenje u prvom tick-u u radno vreme, a zatvaranje 9004 pokazuje „Oprema je vraćena“ ili otkazivanje.
- **Dokumentacija:**
  - ADR 0004 u posledicama navodi korake 4 i 5 i to da `reevaluateEquipment` šalje i obaveštenja o prethodniku;
  - ADR 0001 navodi `equipmentStatus` među pomoćnicima (ne kao čist modul);
  - ADR 0003 navodi `adminRentalClose.close`;
  - `CLAUDE.md` pokazuje na ovaj spec;
  - `CONTEXT.md` je ažuriran tokom brainstorma (Ugrožena rezervacija, Zatvaranje iznajmljivanja).

## Testing decisions

Dobar test ide kroz interfejs modula: čiste funkcije sa eksplicitnim `now`, a Convex sloj kroz javne funkcije i `runTick(ctx, fakeNow)` u convex-test, kao `timeEngine.test.ts`, `rentals.test.ts` i `adminRentals.test.ts`.

- **`rentalTimeline` (vitest, čisto).**
  - `equipmentNoticesDue`: upozorenje za ugroženu danas, za sledeći radni dan, za petak→ponedeljak, ne za kasniju dok joj prozor nije otvoren, za kasniju sa otvorenim prozorom; ne ponovo sa `lateWarnedAt`; ne za rezervaciju pre `reservedEnd` prethodnika; „vraćena“ samo upozorenima; spojena varijanta uz otvoren prozor i slobodnu opremu i bez `pickup_available` za istu stavku; obična „vraćena“ kad drugu rezervaciju termin zauzima; ništa posle kraja termina.
  - `overdueNoticeDue`: prvo u `reservedEnd` i u 20:00; podsetnik u +30 i +60, ne u +29; noć i vikend bez podsetnika; ponedeljak 08:00 tačno jedan; pečat sprečava duplikat u istom koraku; DST.

  Hvata greške u pravilima vremena; ne hvata pogrešna čitanja iz baze.
- **`rentalLifecycle.closeDecision` i `statusReasonError`:** nije aktivno, kraj nije prošao (i tačno `reservedEnd`, koji prolazi), napomena od 4 i 201 znaka i skraćivanje razmaka.
- **`notificationMessages`:** svi novi šabloni, prvo prekoračenje sa i bez dodatka o vraćanju, spojena varijanta, oba statusa povlačenja, 0 din kod zatvaranja.
- **Convex (convex-test):**
  - korak 4: pečat jednak `reservedEnd`, jedno prvo obaveštenje, ugrožene rezervacije upozorene u istom tick-u, drugi tick ništa; W1 brojač vidi stavku;
  - korak 5: podsetnici po koracima, ništa van radnog vremena, jedan u ponedeljak u 08:00; nova rezervacija ulazi u horizont u 08:00 i dobija upozorenje;
  - `reservations.create` na opremi koja kasni odmah upozorava ugroženu; `swapEquipment` briše pečate, a novi primerak ne nasleđuje upozorenje;
  - `completeReturn` posle kašnjenja: upozorena sa otvorenim prozorom dobija jedno spojeno obaveštenje, upozorena bez prozora „vraćena“, neupozorena ništa;
  - `close`: Dostupna (bez otkazivanja, „vraćena“ upozorenima, bez istorije kad se status ne menja), Na održavanju i Isključena (otkazivanja sa `equipment_withdrawn`, obaveštenja, red istorije sa `rentalId`, bez „vraćena“ i bez `pickup_available`); povratak iz Na održavanju u Dostupna upisuje kontrolu; 0 din daje Plaćeno; `not_overdue`, `not_active` posle vraćanja, `invalid_note`, `NOT_FOUND`, `FORBIDDEN`; obaveštenje `rental_closed` sa napomenom;
  - `getClosePreview`: broj i prvih 5, `null`, autorizacija;
  - `getDetail`: `lateWarnedAt` na ugroženim;
  - `shiftRental` briše pečate prekoračenja.

  Hvata greške u čitanjima, redosledu u transakciji i pečatima; ne hvata stvarno vreme cron-a.
- **Admin.** `look` scenario za W12 sa dugmetom i W15 modal (prazan, greška napomene, pregled otkazivanja, uspeh) na 1280 px i 375 px; Lucy `inspect` nad modalom (forma) i detaljem; `typecheck`, `lint`, `bun run build`.
- **Ručna demonstracija** (dev backend gurnut preko `npx convex dev --once`; pripremljena, ali u S6 nije izvedena, jer je vlasnik projekta odlučio da je preskoči):
  - `dev:shiftRental` nad 9004 pravi prekoračenje, a Ivana dobija obaveštenje;
  - Marko (9005) dobija upozorenje i menja primerak;
  - ili administrator zatvara 9004 sa statusom Dostupna i Marko dobija „Oprema je vraćena“;
  - ili zatvara sa Na održavanju i Markova rezervacija je otkazana.

## Van opsega

- W9 promena statusa opreme iz pregleda i detalja opreme, W10 kontrole i W14 odluke (S7; koriste `changeEquipmentStatus`).
- Push obaveštenja (S9); upozorenja stižu samo u listu u aplikaciji.
- Izmene mobilne aplikacije.
- W16 evidencija uplate i plaćanje zatvorenog iznajmljivanja (S8).
- Novi seed scenariji.
- Prikaz `cancelReason` u W12 (poznat nedostatak iz S3).
- Ponovno upozorenje iste rezervacije posle drugog prekoračenja na istom primerku.
