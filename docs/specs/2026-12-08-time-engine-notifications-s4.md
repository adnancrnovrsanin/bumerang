# Vremenski motor i obaveštenja (S4)

Datum: 2026-12-08
Status: implementirano (spojeno na `master` zaključno sa `8e4a378`)

## Problem

Posle S3 korisnik može da rezerviše, otkaže i zameni primerak, ali sistem ne reaguje na protok vremena. Rezervacija koja nije preuzeta do rezervisanog kraja ostaje zauvek u stanju Rezervisano i dalje zauzima mesto u ograničenju od 5 predstojećih rezervacija. Korisnik ne dobija nikakvo obaveštenje da je preuzimanje moguće, da mu je rezervacija istekla ili da je otkazana jer prethodnik nije vratio opremu. Tab Obaveštenja je prazno mesto „u pripremi“, a korisnik nema istoriju, pa otkazane i istekle rezervacije nestaju bez traga (pretp. 44).

## Rešenje

Backend dobija vremenski motor: Convex cron na svaki minut pokreće jedan korak (`runTick`) koji prebacuje nepreuzete rezervacije posle rezervisanog kraja u Isteklo ili u Otkazano sa razlogom oprema nije vraćena (pretp. 10 i 11) i šalje obaveštenje da je preuzimanje moguće kad se otvori prozor za preuzimanje i oprema je slobodna (pretp. 8, 10 i 43). Mutacije koje menjaju ko drži primerak (rezervacija, otkazivanje, zamena) pozivaju isti pomoćnik odmah, pa korisnik ne čeka sledeći minut.

Sva obaveštenja ulaze kroz jedan pomoćnik `notify`, koji upisuje red u listu obaveštenja sa srpskim tekstom napisanim na serveru. U S4 stižu tri vrste: preuzimanje je moguće, rezervacija je istekla i rezervacija je otkazana jer oprema nije vraćena. Push dolazi u S9 kroz isti pomoćnik.

U mobilnoj aplikaciji tab Obaveštenja prikazuje listu sa nepročitanim oznakama, brojem novih i vremenom. Dodir označava obaveštenje kao pročitano i vodi na rezervaciju ili u istoriju. Tab dobija bedž sa brojem nepročitanih. Tab Rezervacije dobija segment Predstojeće | Istorija, a Istorija prikazuje sve stavke koje više nisu u toku.

## Korisničke priče

1. Kao korisnik, kad se otvori prozor za preuzimanje moje rezervacije (sat pre početka, ali ne pre 08:00) i oprema je slobodna, dobijam obaveštenje „Preuzimanje je moguće“ sa nazivom opreme i terminom.
2. Kao korisnik, kad se prozor za preuzimanje otvori dok opremu još zauzima tuđa rezervacija čiji termin traje ili tuđe aktivno iznajmljivanje, obaveštenje da je preuzimanje moguće stiže tek kad se oprema oslobodi, najkasnije minut posle toga.
3. Kao korisnik, kad rezervišem termin čiji je prozor za preuzimanje već otvoren, a oprema je slobodna, obaveštenje da je preuzimanje moguće stiže odmah.
4. Kao korisnik, kad drugi korisnik otkaže svoju rezervaciju čiji je termin u toku i time oslobodi opremu za moju rezervaciju sa otvorenim prozorom, odmah dobijam obaveštenje da je preuzimanje moguće.
5. Kao korisnik, kad zamenim primerak i novi primerak je slobodan dok je prozor za preuzimanje otvoren, odmah dobijam obaveštenje da je preuzimanje moguće za novi primerak.
6. Kao korisnik, za jednu rezervaciju dobijam obaveštenje da je preuzimanje moguće najviše jednom.
7. Kao korisnik, kad rezervisani kraj prođe bez preuzimanja, a oprema je bila slobodna tokom celog termina, moja rezervacija prelazi u Isteklo i dobijam obaveštenje „Rezervacija je istekla“.
8. Kao korisnik, kad rezervisani kraj prođe bez preuzimanja, a prethodnik je držao opremu u bilo kom delu mog termina, moja rezervacija prelazi u Otkazano sa razlogom oprema nije vraćena i dobijam obaveštenje „Rezervacija je otkazana“ koje kaže da oprema nije vraćena na vreme.
9. Kao korisnik, istekla ili otkazana rezervacija odmah nestaje iz liste predstojećih rezervacija i ne ulazi više u ograničenje od 5.
10. Kao korisnik, na tabu Obaveštenja vidim svoja obaveštenja od najnovijeg, svako sa naslovom, tekstom i vremenom („Danas, 12:53“, „Juče, 16:30“ ili „29. 11.“), a nepročitana su označena tačkom i podebljanim naslovom.
11. Kao korisnik, u zaglavlju liste obaveštenja vidim „N nova“ kad imam nepročitanih obaveštenja.
12. Kao korisnik, na tabu Obaveštenja vidim bedž sa brojem nepročitanih obaveštenja, koji nestaje kad ih sve pročitam.
13. Kao korisnik, kad dodirnem obaveštenje, ono postaje pročitano i ostaje u listi.
14. Kao korisnik, dodirom na obaveštenje o rezervaciji koja je još Rezervisano otvaram detalj te rezervacije, a dodirom na obaveštenje o istekloj ili otkazanoj rezervaciji otvaram Istoriju.
15. Kao korisnik, obaveštenje mogu da otvorim i bez veze sa serverom; oznaka pročitano stiže na server kad se veza vrati.
16. Kao korisnik, kad još nemam obaveštenja, vidim prazno stanje „Još nemaš obaveštenja.“
17. Kao korisnik, nova obaveštenja se pojavljuju u listi i u bedžu bez osvežavanja (pretp. 45).
18. Kao korisnik, na tabu Rezervacije biram segment Predstojeće ili Istorija; Predstojeće je postojeća lista M9.
19. Kao korisnik, u Istoriji vidim svoje stavke u stanjima Završeno, Zatvoreno, Otkazano i Isteklo, od najnovije.
20. Kao korisnik, za Završeno i Zatvoreno u Istoriji vidim datum, trajanje, iznos i status plaćanja, a za Zatvoreno i oznaku da ga je zatvorio administrator.
21. Kao korisnik, za Otkazano i Isteklo u Istoriji vidim datum i rezervisani termin sa stanjem, bez trajanja i iznosa (pretp. 44).
22. Kao korisnik, kad nemam nijednu stavku u istoriji, vidim „Istorija je prazna.“
23. Kao razvojni tim, jednom komandom pomeramo termin rezervacije u odnosu na sadašnji trenutak, da bismo prikazali otvaranje prozora i istek bez čekanja satima.

## Arhitektura

Arhitektura sledi ADR 0001 (čisti domenski moduli, upiti bez `Date.now()`), ADR 0003 (klijentski offline gate) i novi ADR 0004 (cron na svaki minut sa pečatima i izvedenim ishodom isteka).

### Moduli

1. **Čist modul `rentalTimeline`** (`convex/lib/`, bez Convex importa, ES2017). Mali interfejs koji krije pretp. 8, 10, 11 i 43:
   - `isEquipmentFreeNow`: pravilo Slobodne opreme (nema aktivnog iznajmljivanja tog primerka i nema druge rezervacije tog primerka čiji je termin u toku).
   - `pickupNotificationsDue({ reserved, activeRental, now })`: vraća rezervacije kojima je prozor otvoren (`pickupWindowStart(reservedStart) <= now < reservedEnd`), koje nemaju `pickupNotifiedAt` i čija je oprema slobodna u odnosu na njih.
   - `expiryOutcome(reservation, predecessor, now)`: vraća `"expired"` ili `"cancelled_not_returned"`. Prethodnik je iznajmljivanje istog primerka koje ga trenutno drži, ili poslednje sa `actualStart` pre ovog termina. Termin je blokiran ako se interval držanja prethodnika `[actualStart, actualEnd ?? now)` seče sa `[reservedStart, reservedEnd)`. Kasnije iznajmljivanje ne može da drži ovaj termin, jer rano preuzimanje traži slobodnu opremu.
2. **Čist modul `notificationMessages`** (`convex/lib/`): `notificationContent(type, params) → { title, body }` sa srpskim šablonima (obraćanje sa „ti“, naziv opreme umesto tipa da se izbegne rod). Kasniji slice-ovi dodaju samo granu ovde.
3. **Backend pomoćnik `notify`** (`convex/lib/`): `notify(ctx, { userId, type, rentalId, params })` je jedino mesto koje upisuje obaveštenje. S9 ovde dodaje push.
4. **Vremenski motor `timeEngine`** (`convex/`), dubok modul sa dve ulazne tačke:
   - `reevaluateEquipment(ctx, equipmentId, now)`: čita stavke tog primerka po `by_equipment_and_reservedStart` sa početkom `<= now + 1 h`, opadajuće, najviše 50, i zadržava one u stanju Rezervisano; aktivno iznajmljivanje čita po `by_equipment_and_state` (`.first()`). Poziva `pickupNotificationsDue` i za svaku vraćenu rezervaciju zove `notify` i upisuje `pickupNotifiedAt`; vraća broj poslatih obaveštenja. Ne šalje ništa za opremu čiji status nije Dostupna. Čitanje po početku termina je namerno: `by_equipment_and_state` vraća redove po redosledu kreiranja, pa bi na primerku sa 50+ rezervacija rezervacija kojoj je prozor otvoren ili ona koja upravo drži primerak mogla da ostane van ograničenja.
   - `runTick(ctx, now)`: (1) istek: `by_state_and_reservedEnd`, Rezervisano sa krajem `<= now`, najviše 100 redova; za svaki čita prethodnika, poziva `expiryOutcome`, menja stanje, zove `notify` i `reevaluateEquipment` za taj primerak; (2) otvaranje prozora: `by_state_and_reservedStart`, Rezervisano sa početkom `<= now + 1 h`, najviše 200 redova; `reevaluateEquipment` za svaki različit primerak.
   - `tick`: interna mutacija koja zove `runTick(ctx, Date.now())`. `crons.ts` je pokreće na svaki minut.
5. **Korisnički adapter `notifications`** (`convex/`): `list` (paginiran, od najnovijeg), `unreadCount` (ograničeno čitanje), `markRead`.
6. **Proširenje adaptera `reservations`**: novi upit `listHistory`; `create`, `cancel` i `swapEquipment` posle upisa zovu `reevaluateEquipment` (zamena za oba primerka).
7. **Razvojni adapter `dev`** (`convex/`): interna mutacija `shiftRental`.
8. **Mobilni modul `notifications`** (`apps/mobile/src/features/notifications/`) i proširenje modula `reservations` za segment Istorija; bedž u `app-tabs`.

### Tok podataka

- **Jedna transakcija po koraku.** `runTick` je jedna Convex mutacija: promena stanja, upis obaveštenja i pečat se dešavaju zajedno ili nijedno. Istek ide pre otvaranja prozora, a istek poziva `reevaluateEquipment` za isti primerak, pa se sledeća rezervacija sa već otvorenim prozorom obaveštava u istom minutu.
- **Konkurentnost.** Sukob sa korisničkom mutacijom (npr. otkazivanje u istom trenutku kad tick ističe rezervaciju) serijalizuje Convex OCC; druga transakcija vidi novo stanje. Otkazivanje posle isteka dobija postojeću poruku „Ovu rezervaciju više nije moguće otkazati.“
- **Idempotentnost.** Svaki red se pre akcije proverava po stanju i pečatu. Ostatak preko ograničenja čitanja obrađuje sledeći minut. Bez `.filter()` i bez neograničenog `.collect()`.
- **Granice intervala** (poluotvoreni, odluke pre S0): istek kad je `reservedEnd <= now`; prozor otvoren kad je `pickupWindowStart(reservedStart) <= now < reservedEnd`.
- **Reaktivnost.** `notifications.list`, `notifications.unreadCount` i `reservations.listHistory` nemaju vremenske argumente jer čitaju terminalna stanja i pečate. Oznake vremena računa klijent iz `todayStartMs` (`useBelgradeClock`). `listUpcoming` gubi istekle stavke sam, čim tick promeni stanje.

### Obrada grešaka

- Motor nema korisničke greške. Neočekivan izuzetak u tick-u poništava celu transakciju; sledeći minut pokušava ponovo. Mrtav red ne blokira red čekanja jer se svaki red proverava po stanju i pečatu.
- `markRead` je idempotentan (već pročitano ostaje nepromenjeno); za tuđi ili nepoznat id baca `NOT_FOUND` preko `appError`.
- `markRead` je jedina mobilna mutacija koja ne ide kroz `useGuardedMutation`: Convex je bez veze stavlja u red i šalje posle povratka veze, što je za oznaku pročitano željeno ponašanje. Dodir uvek odmah navigira, bez banera.

## Implementacione odluke

- **Šema.** Uklonjen je `rentals.slotBlockedByPredecessor` (nije ga koristio nijedan red ni kod; ishod isteka se izvodi, ADR 0004). Novih indeksa nema: `by_state_and_reservedEnd`, `by_state_and_reservedStart`, `by_equipment_and_state`, `by_equipment_and_reservedStart`, `by_user`, `by_user_and_readAt` i `by_user_and_state_and_reservedStart` pokrivaju sva čitanja.
- **Prethodnik pri isteku.** Prvo se čita aktivno iznajmljivanje tog primerka (`by_equipment_and_state`, `.first()`); ako postoji, nije sama stavka i njegov `actualStart` je pre `reservedEnd`, ono je prethodnik. Inače se čita opadajuće po `by_equipment_and_reservedStart` sa `reservedStart < reservation.reservedStart`, ograničeno na 20 redova, i uzima se prvi red sa definisanim `actualStart`; otkazane i istekle stavke se preskaču jer nemaju `actualStart`. Aktivno iznajmljivanje ide prvo jer bi dugo prekoračenje, posle kojeg je 20+ kasnijih stavki već otkazano ili isteklo, ispalo iz prozora od 20 redova, pa bi sledeći korisnik pogrešno dobio Isteklo umesto Otkazano.
- **Stanje posle isteka.** Isteklo: `state: "expired"`. Blokiran termin: `state: "cancelled"`, `cancelReason: "not_returned"`. Obaveštenje se šalje u istoj mutaciji. Ako primerak više ne postoji, u tekstu obaveštenja stoji „Oprema“.
- **Vrste obaveštenja u S4.** `pickup_available`, `reservation_expired`, `reservation_cancelled` (sa razlogom `not_returned`). Postojeći `notificationTypeValidator` se ne menja. Korisnik ne dobija obaveštenje kad sam otkaže rezervaciju (specifikacija to ne traži).
- **Šabloni** (`notificationContent`):
  - `pickup_available`: naslov „Preuzimanje je moguće“, tekst „{naziv} · {danas|Dan, D. M.} {HH:MM–HH:MM}. Oprema te čeka na mestu za preuzimanje.“
  - `reservation_expired`: naslov „Rezervacija je istekla“, tekst „{naziv} · {Dan, D. M.} · {HH:MM–HH:MM}. Oprema nije preuzeta do kraja termina.“
  - `reservation_cancelled` / `not_returned`: naslov „Rezervacija je otkazana“, tekst „{naziv} · {Dan, D. M.} · {HH:MM–HH:MM}. Oprema nije vraćena na vreme, pa termin nije mogao da se iskoristi.“
  - Naslov i tekst se upisuju u red u trenutku slanja; kasnija promena naziva opreme ih ne menja.
- **`notifications.list`.** Paginiran upit (`paginationOptsValidator`) nad `by_user` opadajuće. Svaka stavka: `_id`, `_creationTime`, `type`, `title`, `body`, `isRead`, `target`. `target` server računa iz trenutnog stanja povezane stavke: `{ kind: "reservation", rentalId }` kad je Rezervisano, `{ kind: "history" }` kad je u stanju istorije, `null` kad nema povezane stavke ili je stavka Aktivno (S5 dodaje cilj za aktivno).
- **`notifications.unreadCount`.** Čita `by_user_and_readAt` sa `readAt` nedefinisanim, `take(100)`; vraća broj, a klijent prikazuje „99+“ iznad 99.
- **`notifications.markRead({ notificationId })`.** `notificationId` je string koji se normalizuje na serveru. Postavlja `readAt` serverskim vremenom samo ako je nepročitano; vlasnik je jedini koji sme, a nepoznat, neispravan ili tuđ id baca `NOT_FOUND` („Obaveštenje nije pronađeno.“).
- **`reservations.listHistory`.** Četiri ograničena čitanja (`by_user_and_state_and_reservedStart` za `completed`, `closed`, `cancelled`, `expired`, po 50, opadajuće), spojena i sortirana po `reservedStart` od najnovije, pa po `_creationTime`. Stavka nosi `rentalId`, naziv opreme (ili „Nepoznata oprema“), stanje, `reservedStart`, `reservedEnd`, a za Završeno i Zatvoreno i `actualStart`, `actualEnd`, `amount`, `paymentStatus` kad su upisani; za Otkazano i Isteklo ta polja izostaju. Bez fotografija, napomene i poziva na broj (detalj istorije je S5 i S8).
- **`dev.shiftRental({ number, startOffsetMinutes, durationMinutes })`.** Interna mutacija, samo za stavku u stanju Rezervisano (traži je među prvih 1000 po `by_state_and_reservedStart`). Postavlja `reservedStart = Date.now() + startOffsetMinutes` minuta i `reservedEnd = reservedStart + durationMinutes` minuta, briše `pickupNotifiedAt` i odmah zove `reevaluateEquipment`, čiji rezultat vraća kao `pickupNotified`. Trajanje mora biti pozitivan ceo broj, a pomeraj ceo broj minuta. Ne proverava pravila termina (celi sati, radno vreme), jer služi demonstraciji.
- **Cron.** `crons.interval("time engine tick", { minutes: 1 }, internal.timeEngine.tick, {})`.
- **Seed.** `seedDev` preko interne mutacije `seed.seedNotificationItem` idempotentno dodaje obaveštenje `reservation_expired` za postojeću isteklu stavku 9010 (Marko), da lista u demonstraciji nije prazna, i vraća `notificationsCreated`. Ostala obaveštenja pravi pravi tick.
- **Mobilni tab Obaveštenja.** Ruta `(tabs)/obavestenja` renderuje ekran iz modula `notifications`: zaglavlje „Obaveštenja“ sa čipom „N nova“, lista preko `usePaginatedQuery` (prvih 20, učitavanje još na kraju liste), red sa tačkom za nepročitano, naslovom (podebljanim dok je nepročitano), tekstom i oznakom vremena. Prazno stanje „Još nemaš obaveštenja.“ sa ikonom zvona. Ruta izvozi `ErrorBoundary` preko `RouteErrorView`.
- **Oznaka vremena.** Čista funkcija `formatNotificationTime(createdMs, todayStartMs)` u `lib/time`: „Danas, HH:MM“, „Juče, HH:MM“, inače „D. M.“.
- **Bedž.** `app-tabs` dodaje `NativeTabs.Trigger.Badge` na Obaveštenja iz `notifications.unreadCount`; sakriven na 0, „99+“ iznad 99. Na vebu `app-tabs.web` prikazuje apsolutno pozicioniran `Chip` uz ikonu, bez promene veličine dugmeta, a oznaka pristupačnosti postaje „Obaveštenja, N nepročitanih“.
- **Pročitano offline.** `useMarkNotificationRead` je jedina mobilna mutacija preko običnog `useMutation`: optimistički označava stavku pročitanom u paginiranoj listi i smanjuje `unreadCount` za 1 ako je bila nepročitana (ADR 0003).
- **Segment Rezervacije.** Tab Rezervacije dobija na vrhu segment Predstojeće | Istorija; izbor je URL parametar `segment` (`istorija` otvara Istoriju), da bi obaveštenje moglo da otvori Istoriju. Predstojeće je postojeća lista M9 bez izmena.
- **Red Istorije** (po m-istorija): Završeno „Čet, 3. 12. · 3 h 10 min“, iznos i čip Plaćeno/Neplaćeno; Zatvoreno isto uz „· zatvorio administrator“; Otkazano i Isteklo „Pon, 30. 11. · 12:00–14:00“ i čip stanja. Redovi nisu dodirljivi do S5/S8. Prazno stanje „Istorija je prazna.“
- **Dokumentacija.** `CLAUDE.md` u korenu pominje ADR 0004 uz ostale ADR teme i vremenski motor među stvarima pre čije izmene se čitaju ADR-ovi; ADR 0001 navodi `rentalTimeline` i `notificationMessages`; ADR 0003 beleži izuzetak za `markRead`.

## Testing decisions

Dobar test ovde ide kroz interfejs modula: čiste funkcije sa eksplicitnim `now`, a Convex sloj kroz `runTick(ctx, fakeNow)` i javne funkcije u convex-test, kao postojeći `reservations.test.ts` i `adminRentals.test.ts`. Cron sam po sebi se ne testira (convex-test ga ne pokreće, a omotač je trivijalan).

- **`rentalTimeline` (vitest, čisto).** Prozor: odsecanje na 08:00, termin u ponedeljak od 08:00, tačno `reservedEnd`, minut pre otvaranja. Bez obaveštenja kad: već postoji pečat, postoji aktivno iznajmljivanje, druga rezervacija je u toku. `expiryOutcome`: nema prethodnika; prethodnik vratio pre početka; vratio tačno u `reservedStart` (Isteklo, poluotvoreno); vratio usred termina (not_returned); još aktivan (not_returned). Hvata greške u pravilima vremena; ne hvata pogrešno čitanje iz baze.
- **`notificationMessages` (vitest).** Sva tri šablona sa danas i drugim danom.
- **`formatNotificationTime` (vitest).** Danas, juče, starije, vikend promene DST-a.
- **`timeEngine` i adapteri (convex-test).**
  - istek u Isteklo uz jedno obaveštenje; blokiran termin u Otkazano/not_returned uz obaveštenje;
  - dva uzastopna tick-a daju jedno obaveštenje;
  - obaveštenje o preuzimanju stiže kad se prozor otvori, a ne pre;
  - zauzet primerak čeka; kad u istom tick-u istekne rezervacija koja ga zauzima, sledeća dobija obaveštenje;
  - `create` unutar prozora šalje odmah; `cancel` usred termina oslobađa sledeću; `swapEquipment` obaveštava na novom primerku;
  - oprema koja nije Dostupna ne dobija obaveštenje o preuzimanju, a dobija ga u prvom tick-u posle povratka u Dostupna;
  - najviše 100 isteka po tick-u, ostatak u sledećem;
  - rezervacija napravljena posle 50 udaljenih rezervacija istog primerka ipak dobija obaveštenje o preuzimanju;
  - aktivan prethodnik iza 20+ otkazanih stavki daje Otkazano/not_returned;
  - `markRead` samo za vlasnika i idempotentno; `unreadCount`; `list` sa `target` po stanju;
  - `listHistory`: četiri stanja, redosled, polja bez iznosa za Otkazano i Isteklo;
  - seedovan par 9004/9005 daje Otkazano/not_returned.
  Hvata greške u čitanjima i transakcijama; ne hvata stvarno vreme cron-a.
- **Mobilno.** `bun run typecheck` i lint. Ručna provera na uređaju: `npx convex run dev:shiftRental` otvara prozor, pojavljuju se obaveštenje i bedž, dodir otvara detalj; posle kraja termina stavka je u Istoriji kao Isteklo.

## Van opsega

- Push obaveštenja, expo-notifications, registracija i uklanjanje tokena (S9).
- Obaveštenja o početku i završetku iznajmljivanja, podsetnik sat pre kraja (S5).
- Pečat i podsetnici prekoračenja, `predecessor_late` i `predecessor_returned`, zatvaranje iznajmljivanja (S6).
- Otkazivanje zbog povlačenja opreme i njegovo obaveštenje (S7).
- Obaveštenja o uplati i podsetnik petog dana (S8).
- Detalj stavke iz istorije, plaćanje iz istorije i veza „Istorija i plaćanja“ u profilu (S5 i S8).
- „Označi sve kao pročitano“ i brisanje obaveštenja.
- Izmene administratorske veb aplikacije.
