# Životni ciklus opreme, redovne kontrole i prijave problema (S7)

Datum: 2026-12-10
Status: implementirano (spojeno na `master` zaključno sa `89f8f12`)

## Problem

Posle S6 administrator može da doda i izmeni opremu i da zatvori iznajmljivanje u prekoračenju, ali još nema nijedan tok za svakodnevno vođenje statusa opreme, redovnih kontrola i prijava problema. Stranice „Kontrola opreme“ (W10) i „Prijave problema“ (W14) su prazne stranice „u pripremi“, a iz pregleda i detalja opreme (W5, W6) nije moguće promeniti status opreme (W9) niti evidentirati redovnu kontrolu. Zbog toga administrator ne može da povuče pokvarenu opremu na održavanje ili da je isključi, ne vidi opremu kojoj je kontrola dospela na jednom spisku, niti može da obradi prijave korisnika i sprovede Tok 2 iz analize zahteva.

U mobilnoj aplikaciji korisnik za sada može da prijavi problem samo iz aktivnog iznajmljivanja (S5). Ako na mestu za preuzimanje i vraćanje zatekne oštećenu opremu ili opreme uopšte nema, ne može da podnese prijavu iz rezervacije pre preuzimanja (pretp. 17, 35) da bi se zaštitio od tuđe štete. Kartice u Istoriji nisu klikabilne, pa korisnik ne vidi fotografije sa svog vraćanja ni napomenu administratora kod zatvorenog iznajmljivanja, niti može da prijavi problem iz završenog ili zatvorenog iznajmljivanja.

## Rešenje

Administrator dobija sva tri nedostajuća operativna toka nad opremom i prijavama, izgrađena nad jednim zajedničkim mehanizmom promene statusa i pregleda otkazivanja rezervacija:

1. **Promena statusa opreme (W9).** Iz svakog reda u pregledu opreme (W5) i iz zaglavlja detalja opreme (W6) administrator otvara dijalog promene statusa. Vidi sva tri statusa (sa trenutnim statusom označenim i onemogućenim), upisuje razlog promene (5–200 znakova) i pre potvrde vidi tačan broj i listu rezervacija koje će biti otkazane pri povlačenju dostupne opreme. Povratak u status Dostupna automatski beleži i redovnu kontrolu sa ishodom ispravna i pomera rok sledeće kontrole.
2. **Redovna kontrola opreme (W10).** Stranica „Kontrola opreme“ prikazuje dve sekcije za dostupnu opremu: Dospela (sortirana po dužini kašnjenja) i Dospeva u narednih 7 dana (sortirana po najbližem roku). Oprema koja je trenutno kod korisnika prikazuje do kada je zauzeta ili od kada kasni, sa linkom ka tom iznajmljivanju, bez dugmeta za kontrolu. Za slobodnu dostupnu opremu administrator sa ove stranice — ili sa detalja bilo kog dostupnog primerka (W6) koji nije kod korisnika — otvara dijalog kontrole, bira ishod (ispravna, na održavanje ili isključiti), upisuje napomenu (opciona do 200 znakova za ispravnu; obavezna 5–200 za povlačenje), vidi novi rok kontrole ili pregled otkazivanja rezervacija i čuva kontrolu.
3. **Prijava problema u mobilnoj aplikaciji (M16) i detalj Istorije (M14 bez naplate).** Na detalju predstojeće rezervacije, čim se otvori prozor za preuzimanje, korisnik dobija dugme „Prijavi problem“ (samo kamera, bez galerije); sistem automatski povezuje prijavu i sa poslednjim prethodnim iznajmljivanjem te opreme (ako postoji). U Istoriji kartice Završeno i Zatvoreno otvaraju detalj iznajmljivanja sa fotografijama sa vraćanja ili napomenom administratora i dugmetom „Prijavi problem“ (kamera ili galerija, bez vremenskog ograničenja; dugme „Plati“ ostaje za S8). Otkazano i Isteklo ostaju statične kartice u listi.
4. **Obrada prijava problema (W14).** Stranica „Prijave problema“ prikazuje nove prijave na vrhu, a obrađene ispod njih; svaki red (i na W6 i W12) vodi na detalj prijave. Na detalju administrator vidi fotografiju prijave, opis, korisnika, izvor prijave („Podneta iz“), trenutni status opreme i povezano iznajmljivanje (odnosno poslednje prethodno iznajmljivanje sa fotografijama sa vraćanja kod prijave pre preuzimanja). Za novu prijavu bira jednu od tri odluke (bez mera, na održavanje ili isključiti) i potvrđuje kroz dijalog potvrde koji prikazuje ishod, automatski generisan razlog u istoriji statusa i pregled otkazivanja rezervacija. Obrađene prijave ostaju dostupne za čitanje, bez mogućnosti izmene.

## Korisničke priče

### Promena statusa opreme (W9)

1. Kao administrator, iz reda u pregledu opreme (W5) ili iz zaglavlja detalja opreme (W6) otvaram dijalog „Promena statusa“.
2. Kao administrator, u dijalogu vidim sva tri statusa opreme (Dostupna, Na održavanju, Isključena) sa kratkim opisom; trenutni status je označen kao „Trenutni status“ i ne može da se izabere.
3. Kao administrator, upisujem razlog promene sa brojačem znakova; razlog kraći od 5 ili duži od 200 znakova (posle skraćivanja razmaka) prikazuje poruku greške i status se ne menja.
4. Kao administrator, pri promeni iz Dostupna u Na održavanju ili Isključena pre potvrde vidim pregled otkazivanja („Biće otkazana N rezervacija“ sa do 5 stavki i brojem ostalih, ili da se nijedna ne otkazuje).
5. Kao administrator, ako oprema trenutno ima aktivno iznajmljivanje, pre potvrde povlačenja vidim informaciju da se aktivno iznajmljivanje završava normalno, bez mogućnosti produženja.
6. Kao administrator, pri promeni iz Na održavanju ili Isključena u Dostupna vidim napomenu da se istovremeno beleži i redovna kontrola sa ishodom ispravna.
7. Kao administrator, posle potvrde povlačenja dostupne opreme sve njene rezervacije u stanju Rezervisano (uključujući one čiji je termin počeo) prelaze u Otkazano, pogođeni korisnici dobijaju obaveštenje, a oprema odmah nestaje iz kataloga.
8. Kao administrator, svaka promena statusa upisuje novi red u istoriju statusa sa vremenom, starim i novim statusom, razlogom i mojim imenom; posle potvrde vidim potvrdu sa brojem otkazanih rezervacija.
9. Kao administrator, pri odustajanju ništa se ne menja; bez veze sa serverom dobijam poruku da veze nema, a moj unos ostaje sačuvan.

### Redovna kontrola opreme (W10)

10. Kao administrator, na stranici „Kontrola opreme“ vidim dve sekcije dostupne opreme: „Dospela“ (sa brojačem, sortirana od najdužeg kašnjenja ka najmanjem, zatim po nazivu) i „Dospeva u narednih 7 dana“ (sortirana od najbližeg roka ka daljem, zatim po nazivu).
11. Kao administrator, na tom spisku ne vidim opremu sa statusom Na održavanju ni Isključena, a ako nijedna dostupna oprema ne dospeva u narednih 7 dana, vidim poruku „Trenutno nema opreme za kontrolu.“
12. Kao administrator, za svaku stavku vidim naziv opreme (link na detalj opreme), period kontrole, datum poslednje kontrole, rok sledeće kontrole i oznaku kašnjenja ili preostalih dana.
13. Kao administrator, za opremu koja je trenutno kod korisnika umesto dugmeta „Kontroliši“ vidim oznaku „Kod korisnika do HH:MM“ (odnosno „Kod korisnika · kasni od <vreme>“ kada je iznajmljivanje u prekoračenju), sa linkom na detalj tog iznajmljivanja.
14. Kao administrator, dugme „Kontroliši“ imam i u zaglavlju detalja svake dostupne opreme (W6), čak i kada rok kontrole nije u narednih 7 dana; ako je oprema kod korisnika, dugme je onemogućeno uz naznaku da je kod korisnika; za nedostupnu opremu se ne prikazuje.
15. Kao administrator, u dijalogu kontrole biram ishod: Ispravna, Na održavanje ili Isključiti, i unosim napomenu (do 200 znakova za Ispravna, opciono; obavezno 5–200 znakova za Na održavanje i Isključiti).
16. Kao administrator, kada izaberem Ispravna vidim novi rok sledeće kontrole; kada izaberem Na održavanje ili Isključiti vidim pregled otkazivanja rezervacija.
17. Kao administrator, posle potvrde sistem upisuje kontrolu u istoriju kontrola sa vremenom, ishodom, napomenom i mojim imenom i ažurira vreme poslednje kontrole i sledeći rok.
18. Kao administrator, kada izaberem Na održavanje ili Isključiti, sistem u istoj transakciji menja status opreme, upisuje promenu u istoriju statusa (sa napomenom kontrole kao razlogom i vezom na kontrolu), otkazuje sve Rezervisane rezervacije i obaveštava pogođene korisnike.
19. Kao administrator, ako korisnik preuzme opremu dok mi je dijalog kontrole otvoren, dijalog to odmah pokazuje i onemogućava čuvanje; isto važi ako drugi administrator u međuvremenu promeni status opreme.

### Prijava problema (M16) i detalj Istorije (M14 bez naplate)

20. Kao korisnik, na detalju predstojeće rezervacije kada je prozor za preuzimanje otvoren vidim dugme „Prijavi problem“ sa kratkim objašnjenjem da me prijava pre preuzimanja štiti od tuđe štete; pre otvaranja prozora dugme se ne prikazuje.
21. Kao korisnik, iz rezervacije u prozoru za preuzimanje podnosim prijavu sa opisom (10–300 znakova) i jednom fotografijom snimljenom isključivo kamerom (izbor iz galerije nije ponuđen).
22. Kao korisnik, kada podnesem prijavu pre preuzimanja, sistem je čuva u stanju Nova, beleži da je podneta iz rezervacije pre preuzimanja i povezuje je i sa poslednjim prethodnim iznajmljivanjem te opreme (ako postoji); vraća me na detalj rezervacije da mogu da preuzmem opremu ili otkažem rezervaciju.
23. Kao korisnik, ako pokušam da pošaljem prijavu iz rezervacije van prozora za preuzimanje ili nakon što je rezervacija istekla ili otkazana, server odbija prijavu jasnom porukom i ne čuva je.
24. Kao korisnik, u Istoriji mogu da otvorim detalj za svako iznajmljivanje u stanju Završeno ili Zatvoreno, dok stavke Otkazano i Isteklo ostaju statične kartice u listi (uz prikaz razloga otkazivanja).
25. Kao korisnik, na detalju iz Istorije vidim opremu, stanje, status plaćanja, rezervisano i stvarno vreme, trajanje, konačan iznos, poziv na broj, fotografije sa vraćanja (za Završeno) ili napomenu administratora (za Zatvoreno), i dugme „Prijavi problem“.
26. Kao korisnik, iz detalja završenog ili zatvorenog iznajmljivanja podnosim prijavu problema (opis 10–300 znakova, fotografija kamerom ili iz galerije, JPG/PNG do 5 MB, bez vremenskog ograničenja); prijava ne menja status opreme.
27. Kao korisnik bez dozvole za kameru kada fotografija mora kamerom, dobijam poruku da je dozvola potrebna i prečicu ka podešavanjima; bez veze sa serverom dobijam poruku da veze nema i unos ostaje sačuvan.

### Prijave problema (W14)

28. Kao administrator, na stranici „Prijave problema“ vidim sve prijave: prvo sve sa statusom Nova (najnovije prvo), zatim sve sa statusom Obrađena (najnovije prvo), sa kolonama Stanje, Oprema, Opis, Korisnik, Podneta iz, Vreme i Odluka; kada prijava nema, vidim prazno stanje.
29. Kao administrator, brojač novih prijava u navigaciji i na W5 ažurira se odmah čim stigne nova prijava ili obradim postojeću.
30. Kao administrator, klik na bilo koji red u listi prijava (i Nova i Obrađena), kao i iz tabela prijava na W6 (detalj opreme) i W12 (detalj iznajmljivanja), otvara detalj prijave.
31. Kao administrator, na detalju prijave vidim fotografiju prijave (sa uvećanjem), pun opis, korisnika (ime, prezime i korisničko ime), vreme, izvor („Podneta iz“), trenutni status opreme i link na detalj opreme.
32. Kao administrator, na detalju prijave podnete pre preuzimanja vidim panel „Poslednje prethodno iznajmljivanje“ sa korisnikom, vremenom, fotografijama sa vraćanja i linkom na detalj tog iznajmljivanja (ili poruku da oprema ranije nije iznajmljivana); za prijavu iz aktivnog, završenog ili zatvorenog iznajmljivanja vidim panel „Povezano iznajmljivanje“ sa istim podacima i linkom.
33. Kao administrator, za novu prijavu biram jednu od tri odluke (Bez mera, Na održavanje, Isključiti) i klikom na „Nastavi“ otvaram dijalog potvrde odluke.
34. Kao administrator, u dijalogu potvrde za sve tri odluke vidim ishod (novi status ili da status opreme ostaje isti), automatski generisan razlog u istoriji statusa („Prijava problema: …“, skraćeno do 200 znakova, samo za čitanje) kada se status menja, napomenu da prijava postaje Obrađena i ne može se menjati, i pregled otkazivanja rezervacija kada dostupna oprema ide na održavanje ili isključenje.
35. Kao administrator, posle potvrde odluke Na održavanje ili Isključiti nad dostupnom opremom, sistem u jednoj transakciji menja status opreme, upisuje istoriju statusa sa vezom na prijavu i generisanim razlogom, otkazuje sve Rezervisane rezervacije, obaveštava pogođene korisnike i označava prijavu kao Obrađena (Tok 2).
36. Kao administrator, ako oprema već ima izabrani status, prijava postaje Obrađena bez upisivanja duplog reda u istoriju statusa i bez otkazivanja; ako prelazi između Na održavanju i Isključena, upisuje se istorija statusa sa 0 otkazivanja; ostale Nove prijave iste opreme ostaju Nova.
37. Kao administrator, na detalju obrađene prijave vidim samo za čitanje donetu odluku, ko ju je obradio i kada, bez mogućnosti izmene; ako drugi administrator obradi prijavu dok mi je detalj otvoren, dijalog potvrde zaključava akciju jasnom porukom.

### Početni podaci za demonstraciju

38. Kao razvojni tim, pokretanjem idempotentnog seeda dobijam i 1 raniju ispravnu kontrolu, 2 Nove prijave (od kojih jedna pre preuzimanja nad opremom sa fotografijama prethodnog vraćanja i 2 predstojeće rezervacije za neposrednu demonstraciju Toka 2) i 1 Obrađenu prijavu.

## Arhitektura

Arhitektura sledi ADR 0001 (čisti domenski moduli bez Convex importa, klijentski prosleđen beogradski ponoćni pečat `todayStartMs`) i ADR 0003 (sve klijentske mutacije kroz `useGuardedMutation`). Izabran je pristup dubokog čistog modula životnog ciklusa opreme iza jednog zajedničkog šava promene statusa i pregleda otkazivanja, sa fokusiranim Convex adapterima po domenskoj odgovornosti. Odbijeni su gomilanje W9/W10/W14 u postojeće velike fajlove opreme i iznajmljivanja (slabija lokalnost) i pisanje pravila linijski u mutacijama (krši ADR 0001 i otežava testiranje rubnih slučajeva).

### Moduli i šavovi

1. **Čist modul validacije (proširenje):**
   - `inspectionNoteError(outcome, note)`: za ishod `ok` dozvoljava praznu napomenu ili do 200 znakova posle skraćivanja; za `maintenance` i `excluded` zahteva 5–200 znakova posle skraćivanja.
   - `statusReasonError(text, label?)`: opšta provera 5–200 znakova sa eksplicitnim porukama za prazan unos u akuzativu (`"Unesi napomenu."` za podrazumevanu vrednost `"napomena"`, odnosno `"Unesi razlog."` za `"razlog"`) tako da S6 tekst na W15 ostaje bajt-identičan dok W9 koristi „Razlog“.
   - `formatReportStatusReason(description)`: gradi `"Prijava problema: " + trimmed`, skraćeno po Unicode kodnim tačkama na najviše 200 znakova sa završnom „…“ kada prelazi ograničenje.

2. **Novi duboki čisti modul `equipmentLifecycle` (ES2017, bez Convex importa):**
   - `statusChangeDecision({ currentStatus, toStatus, reason })`: odbija isti status (`same_status`) i neispravan razlog (`invalid_reason`, polje `reason`), inače vraća skraćeni razlog.
   - `inspectionDecision({ equipmentStatus, hasActiveRental, outcome, note })`: odbija nedostupnu opremu (`not_available`), opremu kod korisnika (`equipment_in_use`) i neispravnu napomenu (`invalid_note`, polje `note`); vraća opcionu skraćenu napomenu i ciljni status (`null` za `ok`, inače `"maintenance" | "excluded"`).
   - `reportSubmitDecision({ rental, description, now })`: za `reserved` dozvoljava podnošenje samo unutar `[pickupWindowStart(reservedStart), reservedEnd)` (`outside_pickup_window` van prozora), dozvoljava `active`, `completed` i `closed`, odbija `cancelled` i `expired` (`not_reportable`), proverava opis (10–300, polje `description`) i vraća `{ description, source, linkPreviousRental }`.
   - `reportProcessDecision({ reportStatus, equipmentStatus, decision, description })`: odbija već obrađenu prijavu (`already_processed`), mapira `no_action` na `targetStatus: null`, a `maintenance`/`excluded` na ciljni status, `willChangeStatus` i `statusReason` preko `formatReportStatusReason`.
   - `classifyInspectionQueue(items, todayStartMs)`: na osnovu `getInspectionState` izdvaja `overdue` (opadajuće po broju dana kašnjenja, pa po nazivu) i `dueSoon` (1–7 dana, rastuće po preostalim danima, pa po nazivu).

3. **Zajednički Convex šav `equipmentStatus` (produbljivanje):**
   - `changeEquipmentStatus` dobija opcione reference `inspectionId` i `problemReportId` pored postojeće `rentalId`; red u `equipmentStatusChanges` upisuje se posle grane statusa kako bi povratak u `Dostupna` nosio novokreirani `inspectionId`, dok unapred prosleđen `inspectionId` (W10) preskače upis druge kontrole. Pravila ostaju jedinstvena: povlačenje `Dostupna` opreme otkazuje do 300 `Rezervisano` stavki (`equipment_withdrawn`) i šalje obaveštenja; povratak u `Dostupna` beleži `ok` kontrolu i osvežava rok; isti status ne menja bazu i vraća `{ changed: false, cancelledCount: 0 }`. (W9 `changeStatus` ne poziva `reevaluateEquipment` jer povučena oprema nema `Rezervisano` rezervacije, a povratak u `Dostupna` beleži kontrolu i datume.)
   - `loadCancellationPreview(ctx: QueryCtx, equipmentId)`: jedna pomoćna funkcija (koriste je i upiti i mutacije u W9, W10, W14 i W15, što uklanja dupliranje iz `adminRentalClose`) koja čita `Rezervisano` stavke primerka (ograničenje 300), vraća ukupan broj i prvih 5 sortiranih po početku termina sa imenom korisnika.

4. **Convex adapteri:**
   - **Adapter opreme (W9, `requireAdmin`):** upit `getStatusChangePreview({ equipmentId })` i mutacija `changeStatus({ equipmentId, toStatus, reason })`.
   - **Novi adapter kontrola (`inspections`, W10, `requireAdmin`):**
     - `listQueue({ todayStartMs })`: čita dostupnu opremu preko indeksa `by_status_and_inspectionDueAt` do `todayStartMs + 7 dana` (limit 500), razvrstava preko `classifyInspectionQueue` (primerci kojima kontrola dospeva danas sa `daysOverdue: 0` ulaze u `overdue`) i za svaki primerak jednim indeksnim čitanjem učitava eventualno aktivno iznajmljivanje (sa `overdueSince: null` kada ne kasni). Lokalni `inspectionStateValidator` ostaje uz `inspections.ts` i `equipment.ts` kako bi `equipmentMeta.ts` ostao čist bez Convex importa.
     - `getPreview({ equipmentId, todayStartMs })`: vraća podatke opreme, stanje kontrole, aktivnog držaoca i `reservedToCancel`.
     - `record({ equipmentId, outcome, note })`: proverava `inspectionDecision`, upisuje red u `inspections`, ažurira `lastInspectionAt` i `inspectionDueAt`, i za `maintenance` / `excluded` poziva `changeEquipmentStatus` sa `inspectionId` i `decision.note ?? args.note.trim()` u istoj transakciji.
   - **Adapter korisničkih iznajmljivanja i rezervacija (M16, M14, `requireUser`):**
     - `reportProblem` se proširuje preko `reportSubmitDecision`; za `source === "reservation"` pretražuje najnovijih 50 kandidata po svakom stanju (`active`, `completed`, `closed`) preko `by_equipment_and_state` sa `.order("desc").take(50)`, traži `previousRentalId` sa upisanim `actualStart` (sortirano opadajuće po `actualStart`, isključujući sopstveni id) i upisuje prijavu sa `source` i opcionim `previousRentalId`.
     - `getHistoryDetail({ rentalId })` vraća detalj korisnikovog `completed` ili `closed` iznajmljivanja (ili `null` za ostala stanja i tuđe stavke) sa URL-ovima fotografija vraćanja, `closeNote` i imenom administratora koji je zatvorio.
   - **Novi adapter prijava problema (`problemReports`, W14, `requireAdmin`):**
     - `list({})`: čita `new` (opadajuće, limit 200) pa `processed` (opadajuće, limit 200) i spaja ih.
     - `getDetail({ reportId })`: vraća pun detalj prijave (ili `null` kad prijava ili primerak opreme ne postoje), podatke korisnika, status opreme, povezano iznajmljivanje, eventualno prethodno iznajmljivanje sa fotografijama sa vraćanja, `reservedToCancel` i `generatedStatusReason`.
     - `decide({ reportId, decision })`: proverava `reportProcessDecision`, po potrebi poziva `changeEquipmentStatus` sa `problemReportId`, ažurira prijavu u `processed` sa `decision`, `processedBy`, `processedAt`.
   - **Adapter administratorskog detalja iznajmljivanja (`adminRentals.getDetail`):** pored `by_rental` spaja i prijave po `by_previousRental` (bez duplikata), pa se na W12 vide i prijave sledećeg korisnika vezane za to prethodno iznajmljivanje.

5. **Korisnički interfejs:**
   - **Veb administracija:** zajednička komponenta pregleda otkazivanja i pomoćnici množine deljeni između W9, W10, W14 i W15, zajednički `FocusedAlert` (`apps/admin/components/focused-alert.tsx`) deljen kroz sva četiri dijaloga i `report-chips.tsx` (`ProblemReportStatusChip`, `ProblemReportDecisionChip`) deljen između W14, W6 i W12; dijalog promene statusa (W9, otvaran iz W5 i W6, sa `RadioGroup` zaključanim preko `getStatusChangeDialogControlState` dok se `preview` učitava), stranica `/kontrola` i dijalog kontrole (W10, otvaran iz `/kontrola` i W6 gde je onemogućeno dugme „Kontroliši“ obmotano u `<Tooltip.Trigger role="group">`), stranica `/prijave`, detalj `/prijave/[id]` i dijalog potvrde odluke (W14). Tabele prijava na W6 i W12 vode na `/prijave/[id]` preko linka na koloni `Opis` (na W6 uz `onRowAction` na redu; na W12 bez `onRowAction` zbog postojećeg eksternog linka ka fotografiji).
   - **Mobilna aplikacija:** postojeći ekran prijave problema dobija režim `cameraOnly` i kontekstni opis za prijavu pre preuzimanja (ruta iz detalja rezervacije); lista Istorije otvara detalj za `Završeno` i `Zatvoreno` (sa fotografijama / napomenom i dugmetom „Prijavi problem“ u standardnom režimu kamera + galerija).

### Tok podataka i konkurentnost

- **Jedna transakcija za povlačenje opreme.** W9 (`changeStatus`), W10 (`record` sa ishodom `maintenance`/`excluded`) i W14 (`decide` sa odlukom `maintenance`/`excluded`) izvršavaju upis kontrole/odluke, promenu statusa, istoriju statusa, otkazivanje rezervacija i kreiranje obaveštenja atomarno u jednoj Convex mutaciji.
- **Konkurentni zapisi (Convex OCC).**
  - Dva administratora obrađuju istu prijavu: drugi vidi `processed` i dobija `CONFLICT` (`already_processed`).
  - Korisnik preuzima opremu dok administrator čuva kontrolu: kontrola čita aktivna iznajmljivanja istog primerka, pa druga transakcija dobija `CONFLICT` (`equipment_in_use`).
  - Dva administratora menjaju status iste opreme na isti ciljni status: drugi dobija `CONFLICT` (`same_status`).
  - Korisnik šalje prijavu pre preuzimanja u trenutku isteka ili povlačenja rezervacije: dobija `CONFLICT` (`outside_pickup_window` ili `not_reportable`).
- **Živi upiti u dijalozima.** Dijalozi za W9, W10 i W14 prate živi preview upit i automatski zaključavaju dugme potvrde uz jasnu poruku ako se oprema u međuvremenu preuzme, promeni status ili prijava bude obrađena (uz čuvar da sopstveni uspešan upis ne izazove bljesak upozorenja pre zatvaranja dijaloga, po obrascu W15).

### Obrada grešaka

- Svi validacioni i konfliktni ishodi bacaju tipizovan `ConvexError` (`NOT_FOUND` ili `CONFLICT` sa `{ reason, field? }`); neispravna fotografija kod `reportProblem` vraća `{ status: "invalid_upload", message }`.
- Upiti detalja i pregleda za nepoznat ili neispravan id vraćaju `null` (UI prikazuje prazno stanje „nije pronađeno“).
- Na klijentima svaka mutacija ide kroz `useGuardedMutation`; `OfflineMutationError` prikazuje „Nema veze sa serverom. Akcija nije izvršena.“ i čuva unos forme.
- Greške sa `field` vezuju se za konkretno polje forme (`reason`, `note`, `description`), dok ostali konflikti idu u fokusirani `Alert` unutar dijaloga ili ekrana.

## Implementacione odluke

- **Izmena šeme:** na tabeli `problemReports` dodaje se jedno opciono polje `source` sa vrednostima `"reservation" | "active" | "completed" | "closed"`. Postojeći zapisi iz S5 bez ovog polja tretiraju se kao `"active"`. Sve ostale tabele, polja i indeksi već postoje.
- **Razlog u istoriji statusa iz prijave (W14):** automatski se formira kao `"Prijava problema: " + skraćeni opis` do 200 Unicode kodnih tačaka (sa „…“ na kraju kada je opis duži), prikazan samo za čitanje u dijalogu potvrde, uz upis `problemReportId` na red u `equipmentStatusChanges`.
- **Odluka jednaka trenutnom statusu (W14):** `changeEquipmentStatus` ne upisuje dupli red u istoriju statusa i otkazuje 0 rezervacija, ali prijava i dalje prelazi u `Obrađena` sa izabranom odlukom. Dijalog potvrde u tom slučaju prikazuje da status opreme ostaje isti bez novog unosa u istoriju statusa (ne prikazuje red „Razlog u istoriji“). Sve druge Nove prijave iste opreme ostaju `Nova`.
- **Dijalog potvrde odluke (W14):** otvara se za sve tri odluke, uključujući „Bez mera“, jer je prelazak u `Obrađena` nepovratan.
- **Kontrola iz detalja opreme (W6) i prikaz kašnjenja na `/kontrola` (W10):** kontrola je dozvoljena nad bilo kojim `Dostupna` primerkom koji nema `Aktivno` iznajmljivanje, bez obzira da li rok dospeva u narednih 7 dana (podnaslov dijaloga prikazuje datum poslednje kontrole, rok i oznaku kašnjenja ili preostalih dana kad postoji). Kada je primerak kod korisnika u prekoračenju, red prikazuje „Kod korisnika · kasni od HH:MM“ (ili „Kod korisnika · kasni od D. M. HH:MM“ ako je kraj bio ranijeg dana), a inače „Kod korisnika do HH:MM“.
- **Napomena kontrole (W10):** za ishod `Ispravna` napomena je opciona (0–200 znakova, uključujući 1–4 znaka); za `Na održavanje` i `Isključiti` obavezna je 5–200 znakova posle skraćivanja. Za sva tri ishoda ažuriraju se `lastInspectionAt` i `inspectionDueAt`.
- **Promena statusa (W9):** dijalog prikazuje sva tri statusa sa opisima, trenutni je označen kao „Trenutni status“ i onemogućen, a radio grupa ostaje zaključana dok se živi `preview` učitava; ulazne tačke su dugme „Status“ u svakom redu tabele W5 (pored „Izmeni“) i dugme „Promeni status“ u zaglavlju W6.
- **Prethodno iznajmljivanje za prijavu pre preuzimanja (M16):** traži se poslednje iznajmljivanje istog primerka u stanjima `active`, `completed` ili `closed` koje ima `actualStart` (sortirano opadajuće po `actualStart`), nezavisno od toga koji korisnik ga je imao; ako oprema nikad nije iznajmljivana, `previousRentalId` ostaje prazan. Ako je prethodno iznajmljivanje još u stanju `Aktivno`, panel „Poslednje prethodno iznajmljivanje“ na W14 prikazuje korisnika, početak, oznaku da je iznajmljivanje još u toku (bez fotografija vraćanja) i link na detalj tog iznajmljivanja.
- **Prijava pre preuzimanja na mobilnom detalju rezervacije:** dugme „Prijavi problem“ sa podnaslovom „Prijava pre preuzimanja te štiti od tuđe štete.“ prikazuje se samo kad je prozor za preuzimanje otvoren (`isPickupWindowOpen`), a ekran prijave u tom režimu sakriva dugme „Izaberi iz galerije“.
- **Istorija u mobilnoj aplikaciji (M14 / M16):** kartice `Završeno` i `Zatvoreno` otvaraju detalj iznajmljivanja (sa fotografijama vraćanja, napomenom zatvaranja, obračunom, pozivom na broj i dugmetom „Prijavi problem“ bez dugmeta „Plati“ koje dolazi u S8). Kartice `Otkazano` i `Isteklo` ostaju statične u listi, a za `Otkazano` se u podnaslovu prikazuje razlog otkazivanja.
- **Oznake izvora prijave („Podneta iz“):**
  - `reservation`: „rezervacije, pre preuzimanja“ (na detalju sa satima termina, npr. „rezervacije 10:00–13:00, pre preuzimanja“);
  - `active`: „aktivnog iznajmljivanja“;
  - `completed`: „završenog iznajmljivanja“;
  - `closed`: „zatvorenog iznajmljivanja“.
- **S7 seed podaci:** idempotentno se dodaju:
  - 1 ranija kontrola sa ishodom `ok` na Canon EOS R6 Mark II;
  - 1 Nova prijava iz rezervacije pre preuzimanja na Sony Alpha A7 IV (vezana za `9001` i prethodno završeno iznajmljivanje `9007` sa 2 fotografije vraćanja; pošto Sony ima 2 predstojeće rezervacije `9001` i `9002`, odluka „Na održavanje“ direktno demonstrira Tok 2);
  - 1 Nova prijava iz završenog iznajmljivanja na Canon EOS R6 Mark II (`9003`);
  - 1 Obrađena prijava sa odlukom `no_action` na Manfrotto 055XPRO3 (`9006`), sa determinističkim `processedAt` (`slotToMs(oldUnpaidDate, 14, 0)`).
- **Dokumentacija:**
  - ADR 0001 navodi `equipmentLifecycle` među čistim modulima, upite `inspections.listQueue` i `inspections.getPreview` sa `todayStartMs`, kao i da `lib/equipmentStatus.ts` sadrži `loadCancellationPreview` i opcione reference `inspectionId`/`problemReportId`;
  - ADR 0003 navodi četiri S7 mutacije (`equipment.changeStatus`, `inspections.record`, `problemReports.decide`, mobilna `rentals.reportProblem`) kroz `useGuardedMutation`;
  - `CLAUDE.md` pokazuje na ovaj spec;
  - Rečnik u `CONTEXT.md` već tačno pokriva sve pojmove S7 i nije zahtevao izmene.

## Testing decisions

Dobar test prolazi kroz interfejs modula na njegovom šavu: čisti domenski moduli testiraju se direktno u Vitest-u sa eksplicitnim vremenima, a Convex sloj kroz javne upite i mutacije u `convex-test` (po uzoru na postojeće testove iz S1–S6).

- **Čisti testovi validacije i `equipmentLifecycle` (Vitest):**
  - `inspectionNoteError`: prazna, 1–4, 200 i 201 znak za `ok`; prazna, 4, 5, 200 i 201 znak (uz skraćivanje razmaka) za `maintenance` i `excluded`.
  - `formatReportStatusReason`: kratak opis, tačno 200 kodnih tačaka, skraćivanje preko 200 uz „…“ i srpska slova (č, ć, đ, š, ž).
  - `statusChangeDecision`: isti status, neispravan razlog, svi dozvoljeni prelazi.
  - `inspectionDecision`: nedostupna oprema, oprema kod korisnika, svi ishodi i validacija napomene.
  - `reportSubmitDecision`: `reserved` pre prozora, u prozoru (uključujući ograničenje od 08:00), tačno u `reservedEnd` (odbijeno), `active`, `completed`, `closed`, odbijeno `cancelled` i `expired`, granice opisa.
  - `reportProcessDecision`: već obrađena prijava, `no_action`, isti status vs promena statusa.
  - `classifyInspectionQueue`: oprema dospela danas ulazi u `overdue`, sortiranje obe sekcije, isključivanje nedostupne opreme i opreme čiji je rok preko 7 dana.
  - Pomoćnici za prikaz otkazivanja, srpsku množinu i stanje kontrola u `StatusChangeDialog` (`getStatusChangeDialogControlState`) u veb aplikaciji.

  Hvata greške u pravilima, granicama intervala i sortiranju; ne hvata čitanja iz baze i transakcioni redosled.

- **Convex integracioni testovi (`convex-test`):**
  - **W9 (promena statusa):** `getStatusChangePreview` (broj, prvih 5 sortiranih, aktivno iznajmljivanje, `null`, autorizacija); `changeStatus` za povlačenje `Dostupna` (otkazivanje svih `Rezervisano`, obaveštenja `equipment_withdrawn`, aktivno iznajmljivanje netaknuto), povratak u `Dostupna` (upis `ok` kontrole i novog roka), prelaz između `Na održavanju` i `Isključena` (samo istorija, 0 otkazivanja), `same_status`, `invalid_reason`, `NOT_FOUND`, `FORBIDDEN`.
  - **W10 (redovna kontrola):** `listQueue` (dve sekcije, redosled, aktivan držalac i držalac u prekoračenju, izuzimanje nedostupne opreme); `getPreview`; `record` (`ok` ažurira rok i upisuje kontrolu; `maintenance`/`excluded` upisuje kontrolu i istoriju statusa sa `inspectionId`, otkazuje rezervacije i šalje obaveštenja; odbijanje za `equipment_in_use`, `not_available`, `invalid_note`, neovlašćenog korisnika).
  - **M16 i W14 (prijave problema):** `reportProblem` iz rezervacije u prozoru (beleži `source: "reservation"` i `previousRentalId` na poslednje aktivno/završeno/zatvoreno iznajmljivanje, ili prazno kad oprema nije iznajmljivana; odbija van prozora), iz `completed` i `closed` (beleži `source`, bez `previousRentalId`), odbija `cancelled`/`expired`, tuđu stavku, loš opis i neispravan upload, nikad ne menja status opreme; `problemReports.list` (`Nova` pre `Obrađena`, najnovije prvo), `getDetail` (fotografija, prethodno iznajmljivanje sa fotografijama vraćanja, pregled otkazivanja, generisan razlog, `null`), `decide` (`no_action`, Tok 2 sa povlačenjem i 2 otkazane rezervacije + `problemReportId` + brojač `newReports` + druge Nove prijave ostaju Nova, odluka jednaka trenutnom statusu bez duple istorije, prelaz `Na održavanju ↔ Isključena` bez otkazivanja, ponovljena odluka odbijena sa `already_processed`, autorizacija).
  - **M14 detalj Istorije:** `getHistoryDetail` za `completed` (fotografije vraćanja), `closed` (napomena i administrator), `null` za ostala stanja i tuđe stavke.
  - **Seed:** idempotentnost S7 kontrole i 3 prijave pri ponovljenom pokretanju `seedDev` (uključujući tačan broj Storage fotografija bez siročadi).

  Hvata greške u indeksima, transakcionom redosledu, OCC pravilima i brojačima; ne hvata vizuelni raspored ni rad kamere na uređaju.

- **Provera aplikacija (izvršeno na `89f8f12`):**
  - Backend: `@bumerang/backend test` (**24 fajla / 271 test prošlo**).
  - Veb administracija: `bun test apps/admin/lib` (**7 fajlova / 29 testova prošlo**, uključujući `getStatusChangeDialogControlState`), `typecheck`, `lint`, `bun run build`, Lucy `inspect` (**0 grešaka, 0 upozorenja**), i sva tri Playwright `look` scenarija (`equipment-status`, `equipment-inspection`, `problem-reports`) potvrđena kroz `unlazy` gejtove (`ALL MET` na 1280 px i 375 px).
  - Mobilna aplikacija: `typecheck`, `lint` i Lucy `inspect` (**0 grešaka, 0 upozorenja**) su prošli; dev backend je gurnut preko `npx convex dev --once` i seed resetovan (`seed:seedDev`), dok je ručni Expo Go prolaz na fizičkom uređaju za M14/M16 (prijava kamerom pre preuzimanja i detalj Istorije) ostavljen vlasniku projekta.

## Van opsega

- Plaćanje iz detalja Istorije (dugme „Plati“, Stripe Checkout, predračun sa NBS IPS QR kodom) i W16 evidencija uplate (S8).
- Push isporuka obaveštenja o otkazivanju rezervacija na telefon (S9; obaveštenja za sada stižu u listu u aplikaciji).
- Praćenje statusa prijave problema u mobilnoj aplikaciji (van opsega celog projekta).
- Brisanje ili izmena već obrađene prijave problema.
- Brisanje opreme (trajno povlačenje je status Isključena).
- Ponovno otvaranje ili izmena već zabeležene redovne kontrole.
