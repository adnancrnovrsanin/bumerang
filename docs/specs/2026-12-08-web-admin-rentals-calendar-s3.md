# Bumerang veb admin: iznajmljivanja i kalendar rezervacija (S3: W11, W12, W13)

Datum: 2026-12-08
Status: implementirano (spojeno na `master` zaključno sa `0865417`)

## Problem

Posle S1 veb admin ima pun navigacioni okvir, upravljanje opremom, kontrolu i profil, ali su `/iznajmljivanja` i `/kalendar` i dalje placeholder stranice. Mobilni S3 je isporučio rezervacije, otkazivanje i zamenu primerka, a `seedDev` sadrži 6 iznajmljivanja. Administrator još ne može da vidi iznajmljivanja koja korisnici prave, da otvori njihov detalj ni da vidi zauzetost opreme po danu ili nedelji. Zato W11, W12 i W13 ostaju neispunjene, a administrator ne može da prepozna prekoračenja, ugrožene rezervacije, način plaćanja ni fotografije vraćanja.

Postojeći seed pokriva samo rezervisano, aktivno u prekoračenju i završeno neplaćeno. Nema plaćenog, zatvorenog, otkazanog, isteklog, napomene zatvaranja ni fotografija vraćanja, pa se W12 ne može demonstrirati u svim varijantama. Pravilo „ugrožava N“ i nedeljni prikaz kalendara nisu nigde definisani; audit ih je ostavio kao odluke. Ovaj slice ih zaključava i implementira read-only, bez zadiranja u W15, W16, W9, W10 i obradu W14.

## Rešenje

Isporučuje se read-only administratorska polovina S3:

- zajednički admin Convex adapter za iznajmljivanja i kalendar, sa `requireAdmin`, eksplicitnim ugovorima, indeksiranim i ograničenim čitanjima i bez `Date.now()` u upitima;
- W11 pregled svih iznajmljivanja sa pretragom po pozivu na broj, filterima po stanju, statusu plaćanja, opremi i korisniku, URL parametrima, trenutnim/konačnim iznosom, prekoračenjem i brojem ugroženih rezervacija;
- W12 read-only detalj iznajmljivanja sa korisnikom, opremom, terminom, zaključanom cenom, trenutnim ili konačnim iznosom, pozivom na broj, fotografijama vraćanja, podacima o plaćanju, napomenom zatvaranja, ugroženim rezervacijama i prijavama problema bez ijedne akcije;
- W13 kalendar rezervacija u dnevnom prikazu (oprema × sati 08–20) i nedeljnom prikazu (oprema × ponedeljak–petak), sa prelaskom na detalj, vikend porukom i praznim stanjem;
- proširenje `seedDev` na 10 iznajmljivanja, tako da su dostupni plaćeno, zatvoreno, otkazano, isteklo i fotografije vraćanja.

Sve vremeške odluke ostaju deterministične: upiti primaju `todayStartMs` (i `dayStartMs` za kalendar), a trenutni iznos, trajanje, prekoračenje i položaj blokova računa admin klijent na granici minuta. Nijedan upit ne čita zidni sat. Nema novih javnih mutacija, promena šeme ni indeksa; menja se samo interni seed. ADR 0001 i ADR 0003 ostaju nepromenjeni.

## Korisničke priče

1. Kao administrator, na `/iznajmljivanja` vidim sva iznajmljivanja sa korisnikom, opremom, početkom, krajem, iznosom, stanjem i statusom plaćanja.
2. Kao administrator, za aktivno iznajmljivanje vidim trenutni iznos koji se osvežava svakog minuta, za završeno i zatvoreno konačan iznos, a za rezervisano „—“ jer se iznos utvrđuje pri vraćanju.
3. Kao administrator, vidim oznaku prekoračenja i za aktivno iznajmljivanje koje je prešlo rezervisani kraj i za završeno/zatvoreno koje je vraćeno posle njega.
4. Kao administrator, uz aktivno iznajmljivanje u prekoračenju vidim „Ugrožava 1 rezervaciju“ / „Ugrožava 2 rezervacije“ / „Ugrožava 5 rezervacija“.
5. Kao administrator, filtriram po stanju, statusu plaćanja, opremi i korisniku i tražim iznajmljivanje po tačnom pozivu na broj; filteri ostaju u URL-u i vraćaju se posle povratka sa detalja.
6. Kao administrator, kada nijedno iznajmljivanje ne odgovara filterima vidim prazno stanje sa opcijom poništavanja filtera.
7. Kao administrator, kada skup pređe 500 redova vidim mirnu napomenu da su prikazani prvih 500 i da suzim filtere.
8. Kao administrator, otvaram detalj iznajmljivanja i vidim korisnika, opremu, rezervisani i stvarni termin, zaključanu cenu, trenutni ili konačan iznos i poziv na broj.
9. Kao administrator, na detalju vidim fotografije vraćanja kada postoje i jasno prazno stanje kada ih nema; klik otvara sliku u punoj veličini.
10. Kao administrator, za završeno/zatvoreno vidim status plaćanja, a za plaćeno i način i datum uplate; za zatvoreno vidim napomenu i administratora koji ga je zatvorio.
11. Kao administrator, na detalju vidim prijave problema vezane za to iznajmljivanje, read-only, bez odluka.
12. Kao administrator, za aktivno iznajmljivanje u prekoračenju vidim listu ugroženih rezervacija sa korisnikom i terminom i mogu da otvorim svaku od njih.
13. Kao administrator, za nepostojeće ili nevalidno iznajmljivanje vidim „Iznajmljivanje nije pronađeno“ bez eha ID-ja; za grešku učitavanja vidim retry.
14. Kao administrator, na `/kalendar` u dnevnom prikazu vidim kolone po opremi i redove 08–20 za radni dan, sa blokovima koji nose korisnika i stanje.
15. Kao administrator, u nedeljnom prikazu vidim redove po opremi i kolone ponedeljak–petak, sa blokovima tog dana.
16. Kao administrator, otkazane i istekle rezervacije se ne prikazuju; završeno/zatvoreno zauzima do stvarnog kraja, a aktivno u prekoračenju do kraja tekućeg sata.
17. Kao administrator, prelazim sa kalendarskog bloka na detalj iznajmljivanja i breadcrumb me vraća na isti dan/nedelju i filter.
18. Kao administrator, na vikend dobijam poruku da nema termina i prečicu na sledeći radni dan; kada u izabranom periodu nema rezervacija, dobijam jasno prazno stanje.
19. Kao administrator, menjam Dan/Nedelja, prethodni/sledeći period, „Danas“ i filter opreme, a izbor ostaje u URL-u.
20. Kao administrator, na mobilnom ekranu tabela i kalendar ostaju upotrebljivi kroz horizontalni scroll i sažete kolone.
21. Kao administrator, posle ponovnog pokretanja `seedDev` vidim iste demo scenarije bez duplikata, uključujući plaćeno, zatvoreno, otkazano, isteklo i fotografije vraćanja.

## Arhitektura

Arhitektura nastavlja obrazac dubokih modula iz S0–S3: jedan read-only Convex adapter za administratorski read model, čisti domenski helperi bez Convex importa i tanki admin moduli koji drže URL, sortiranje i kalendarsku geometriju izvan Reacta.

### Moduli i šavovi

| Modul | Interface | Uloga |
|---|---|---|
| `packages/backend/convex/adminRentals.ts` | `list`, `getDetail`, `calendar`, `equipmentOptions` | Jedini administratorski read adapter za iznajmljivanja i kalendar. Sve funkcije počinju `requireAdmin`, imaju eksplicitne `args`/`returns` i indeksirana, ograničena čitanja. |
| `packages/backend/convex/lib/rentalMeta.ts` | `PAYMENT_STATUS_LABELS`, `PAYMENT_METHOD_LABELS`, `getRentalOverdueInfo`, `findEndangeredReservations`, `formatEndangeredReservations` | Jedno mesto za prekoračenje, ugrožene rezervacije i labele plaćanja; deli ga backend i admin. |
| `packages/backend/convex/lib/rentalListRead.ts` | `filterRentalRows`, `mergeRentalReads` | Čist merge aktivnih i recent čitanja, dedupe, filteri, finalni cap 500 sa aktivnima prvo i `truncated`; testira se bez Convex okruženja. |
| `packages/backend/convex/lib/time.ts` | dodaje `endOfNextWorkingDay(todayStartMs)` | Kraj sledećeg radnog dana u 20:00, DST-ispravno; koristi ga pravilo ugroženih rezervacija. |
| `apps/admin/lib/rentals-table-registry.ts` | kolone, filter allow-liste, `parseRentalsSearchParams`, `buildRentalsSearchParams` | W11 URL i tabela na jednom mestu. |
| `apps/admin/lib/rental-list.ts` | `sortRentalRows`, `getRentalDisplayAmount`, `getRentalEndDisplay`, `getRentalOverdueLabel`, `RENTAL_STATE_LABELS`; re-export `PAYMENT_STATUS_LABELS`/`PAYMENT_METHOD_LABELS` iz `rentalMeta` | Klijentski izračun bez ponovnog upita; jedini izvor labela stanja za admin (reči iz `CONTEXT.md`), a labele plaćanja se ne dupliraju. |
| `apps/admin/lib/rental-calendar.ts` | URL kalendara, default dan, nedeljni opseg, blokovi, trake, labele | Najrizičnija geometrija izvan Reacta, pokrivena testovima. |
| `apps/admin/lib/clock.ts` | `useBelgradeNowMinuteMs` | Re-render na granici beogradskog minuta; upiti ga ne vide. |
| `apps/admin/lib/return-path.ts` | `sanitizeReturnPath(raw, fallback?)` | Izdvojeno iz equipment registry-ja; W12 koristi fallback `/iznajmljivanja`. |
| `apps/admin/components/kinds/rental-kinds.tsx` | `RentalStateChip`, `PaymentStatusChip`, `OverdueIndicator`, `EndangeredIndicator`, formatiranje termina i korisnika | Deljeni prikaz; reuse `MoneyDisplay`, `BelgradeTimestamp`, `EquipmentPhoto`, `CopyableCode`. |
| `apps/admin/components/query-error-boundary.tsx` | `QueryErrorBoundary` sa naslovom, opisom, retry i resetKey | Izdvojen iz W5; koriste ga W5, W11 i W13 bez promene ponašanja W5. |

Ekranski moduli su `components/rentals/rentals-overview.tsx` (W11), `rental-detail.tsx` (W12) i `rental-calendar.tsx` (W13). Rute su `app/(admin)/iznajmljivanja/page.tsx`, `app/(admin)/iznajmljivanja/[id]/page.tsx` sa `loading.tsx` i `error.tsx`, i `app/(admin)/kalendar/page.tsx`. Sve tri stranice su Server Components sa `export const instant = false`; shell, aktivna navigacija i brojač prekoračenja ostaju nepromenjeni.

### Convex ugovori

`list({ q?, state?, paymentStatus?, equipmentId?, userNameQuery?, todayStartMs })` vraća `{ items, truncated }`.

- `q` se normalizuje preko `normalizeReferenceQuery` i traži preko `by_referenceNumber`.
- `userNameQuery` se rešava preko `search_user` sa filterom `role = "user"` (najviše 10 korisnika), pa preko `by_user_and_state_and_reservedStart` po pronađenim korisnicima (najviše 100 po korisniku).
- `equipmentId` koristi `by_equipment_and_reservedStart`, `state` `by_state_and_reservedStart`, `paymentStatus` `by_paymentStatus_and_actualEnd`, a bez filtera `by_reservedStart` opadajuće.
- Uvek se paralelno čitaju aktivna iznajmljivanja (`by_state_and_reservedStart`, `state = "active"`, `.take(100)`), da prekoračena oprema ne može da ispadne iz ograničenog skupa.
- `mergeRentalReads` spaja aktivna i recent čitanja (aktivna do 100, recent do 500), dedupira po `_id`, primenjuje sve filtere u memoriji i vraća najviše 500 redova sa aktivnima prvo; `truncated` je `true` kada je finalni cap presečen ili je neki read dodirnuo svoj cap.
- `items` nose sirove podatke: `state`, `reservedStart/End`, `actualStart/End`, `pricePerHour`, `finalAmount` (samo završeno/zatvoreno), `paymentStatus/Method/PaidAt`, `overdueSince`, `endangeredCount` i identitet korisnika/opreme + fotografiju.
- `endangeredCount` se računa za svako aktivno iznajmljivanje preko `findEndangeredReservations`; klijent ga prikazuje samo kada je iznajmljivanje u prekoračenju. Za to se čitaju rezervacije iste opreme preko `by_equipment_and_state` (`reserved`, `.take(50)`).
- Ugroženom se smatra rezervacija iste opreme u stanju `reserved` sa `reservedStart >= overdue.reservedEnd` i `reservedStart < endOfNextWorkingDay(todayStartMs)`; `endOfNextWorkingDay` je 20:00 na dan `nextWorkingDayStart(todayStartMs)`.

`getDetail({ rentalId, todayStartMs })` vraća detalj ili `null`.

- `rentalId` se normalizuje preko `ctx.db.normalizeId`; nevalidan ili nepostojeći ID vraća `null`.
- Vraća korisnika, opremu (sa fotografijom i statusom), sva vremena i zaključanu cenu, `finalAmount`, status/način/datum plaćanja, `closeNote`, ime administratora koji je zatvorio, URL-ove fotografija vraćanja, listu ugroženih rezervacija i prijave problema vezane za to iznajmljivanje.
- Fotografije vraćanja se razrešavaju iz `returnPhotoIds`; prijave preko `by_rental` (`.take(50)`); administrator preko `closedBy`; ugrožene rezervacije (`.take(50)`); sve deduplikovano.
- Nema akcija W14/W15/W16.

`calendar({ dayStartMs, view, equipmentId? })` vraća `{ status: "ok", rangeStartMs, rangeEndMs, isWorkingDay, days, equipment, rentals, truncated }` ili `{ status: "invalid_day" }`.

- `dayStartMs` mora biti tačna beogradska ponoć; inače `invalid_day`.
- Dan: izabrani dan; vikend vraća `isWorkingDay: false` i prazne `rentals`/`equipment` bez čitanja baze.
- Nedelja: ponedeljak–petak nedelje (pon–ned) koja sadrži izabrani datum, i kada je izabran vikend; izabrana nedelja (dan) vraća prethodni ponedeljak–petak. `isWorkingDay` opisuje izabrani dan.
- Nevalidan `equipmentId` vraća izračunat opseg i dane sa praznim `rentals`/`equipment`, bez čitanja.
- Čita `by_reservedStart` u opsegu (ili `by_equipment_and_reservedStart` kada je filter opreme aktivan), `.take(500)`, paralelno sa svim aktivnim iznajmljivanjima (`by_state_and_reservedStart`, `.take(100)`), dedupira (aktivna prvo) i odbacuje otkazano/isteklo i redove druge opreme kada je filter aktivan.
- `equipment` sadrži primerke vraćenih iznajmljivanja (dakle i opremu svakog aktivnog iznajmljivanja, čak i kada u periodu nema bloka), plus izabrani primerak iz filtera, sortirano po nazivu (`sr-Latn-RS`).
- `rentals` nose sirove podatke; blokovi se pozicioniraju na klijentu.
- `truncated` je `true` kada neko od dva čitanja dodirne svoj cap.

`equipmentOptions({})` vraća `{ items: Array<{ _id, name, type, status }> }` preko `by_name`, `.take(200)`, sortirano po nazivu. Koristi ga W11 i W13 filter.

### Tok podataka i vreme

- Svi ekrani su žive Convex pretplate; nema ručnog osvežavanja.
- `todayStartMs` dolazi iz `useBelgradeTodayStartMs` i koristi se za `endangeredCount`, `getDetail` ugrožene i default dan kalendara.
- `nowMs` dolazi iz `useBelgradeNowMinuteMs` i koristi se za trenutni iznos, trajanje, prekoračenje i kraj bloka aktivnog prekoračenja. Hook se aktivira na granici beogradskog minuta i na povratak vidljivosti taba; ne menja query args.
- Nijedan upit ne poziva `Date.now()`; ADR 0001 ostaje nepromenjen.
- Nema klijentskih mutacija, pa ADR 0003 nije primenljiv; globalni offline banner i dalje radi.

### Seed

`seedRentalItem` se proširuje poljima `paymentMethod`, `paidAt`, `returnPhotoIds`, `closeNote`, `closedBy`, `cancelReason`. Dodaju se četiri idempotentna scenarija:

- `9007` — završeno, plaćeno karticom, dve fotografije vraćanja, kraj posle rezervisanog (overdue marker).
- `9008` — zatvoreno, plaćeno predračunom, napomena i administrator koji je zatvorio.
- `9009` — otkazano, budući radni dan (kalendar ga mora sakriti).
- `9010` — isteklo, prošli radni dan (kalendar ga mora sakriti).

`resetDevData` već briše `returnPhotoIds`, pa nema siročića. Seed testovi prelaze sa 6 na 10 iznajmljivanja.

### Obrada grešaka

- `requireAdmin` baca `UNAUTHENTICATED`/`FORBIDDEN`; route layout ionako preusmerava neovlašćene na `/prijava`.
- W12 `null` je „Iznajmljivanje nije pronađeno“, bez eha ID-ja.
- W11/W13 imaju lokalni `QueryErrorBoundary` sa retry; header i filteri ostaju vidljivi.
- W12 ima route `error.tsx` sa `extractAppError`, abort porukom, retry i povratkom na listu.
- Nevalidni URL parametri se odbacuju ili svode na default; nepostojeći `oprema` se uklanja kada se opcije učitaju.
- Prazna stanja: W11 „Nema iznajmljivanja“ / „Nema rezultata za izabrane filtere“; W13 vikend / „Nema rezervacija u izabranom periodu“; W12 paneli imaju kratke tekstove praznog stanja.
- `truncated` se prikazuje mirnom napomenom, bez lažne paginacije.

## Implementacione odluke

### W11 — pregled iznajmljivanja

- URL: `?q=&stanje=&placanje=&oprema=&korisnik=`. `q` je tačan normalizovan poziv na broj; `korisnik` je tekst preko `search_user`; `stanje` i `placanje` su allow-liste; `oprema` je ID primerka.
- Select filteri koriste `push`, tekstualne pretrage `replace` sa debounce-om 250 ms; aktivni filteri su chipovi sa uklanjanjem i „Poništi filtere“. Brisanje teksta upisuje URL odmah, zajedno sa tekućim tekstom drugog polja.
- URL se upisuje u tekstualno polje samo dok polje nema fokus (Nazad/Napred, chip, „Poništi filtere“). Dok administrator kuca, zakasneli eho sopstvenog upisa ne sme da pregazi otkucano; pri izlasku iz polja bez zakazanog upisa polje se usklađuje sa URL-om. Vrednosti u URL-u su trimovane, pa se razmak na kraju ne briše dok se kuca.
- Kolone: Korisnik (ime + `@username`, row header, link na detalj), Oprema (fotografija + naziv + tip), Početak (datum + vreme; na malom ekranu i kraj termina), Kraj (rez. vreme / traje / stvarni kraj / „—“), Iznos (trenutni/konačan/„—“), Stanje (chip + prekoračenje + ugroženost), Plaćanje (chip + način/starost), Akcije („Detalj“).
- Kraj je sakriven ispod `md`, a Plaćanje ispod `lg`; na malom ekranu se kraj prikazuje u ćeliji Početka, a payment chip u ćeliji Stanja.
- Starost neplaćenog: za neplaćeno završeno/zatvoreno ispod chipa stoji „{starost} od vraćanja“, merena od `actualEnd`; ispod dana `formatDuration`, od jednog dana celi dani srpskom množinom („1 dan“, „2 dana“, „11 dana“). Računa se na ekranu, `RentalPaymentSummary` ostaje bez `nowMs`.
- Broj redova se najavljuje srpskom množinom („Prikazano 1 iznajmljivanje“, „Prikazano 2 iznajmljivanja“).
- Iznos aktivnog se računa na klijentu preko `calculateRentalAmount(pricePerHour, actualStart ?? reservedStart, nowMs)`; završeno/zatvoreno koristi `finalAmount`; rezervisano/otkazano/isteklo „—“.
- Prekoračenje: aktivno kada `overdueSince` postoji ili je `belgradeHourStart(nowMs) >= reservedEnd`; završeno/zatvoreno kada je `actualEnd > reservedEnd`. Minutaža se zaokružuje naviše na započeti minut (`Math.ceil`) i prikazuje kroz `formatDuration`; kada je minutaža 0, chip prikazuje samo „Prekoračenje“.
- „Ugrožava N“ se prikazuje samo za aktivno u prekoračenju i `endangeredCount > 0`, srpskom množinom. Ugroženom se smatra rezervacija iste opreme u stanju `reserved` sa `reservedStart >= overdue.reservedEnd` i `reservedStart < endOfNextWorkingDay(todayStartMs)`; `endOfNextWorkingDay` je 20:00 na dan `nextWorkingDayStart(todayStartMs)`.
- Sortiranje: aktivno u prekoračenju (najduže kasni prvo), aktivno, rezervisano (najbliži termin), završeno (najnoviji kraj), zatvoreno (najnoviji kraj), otkazano/isteklo (najnoviji početak). Nema korisničkog sortiranja kolona.
- Prvo učitavanje: skeleton grid; refetch: zadržani redovi + tanka progress traka, ali samo ako je prethodni rezultat imao redove (inače skeleton, nikad prazno stanje dok se učitava); `role="status"` najavljuje broj.
- Filter bar i tabela imaju zasebne `QueryErrorBoundary` („Greška pri učitavanju filtera“, „Greška pri učitavanju iznajmljivanja“).
- Empty: „Nema iznajmljivanja“ sa linkom „Pogledaj opremu“ ili „Nema rezultata za izabrane filtere“ + „Poništi filtere“.
- Truncated: „Prikazano je najviše 500 iznajmljivanja, uključujući sva aktivna. Suzi filtere da bi pronašao starija.“

### W12 — detalj iznajmljivanja

- Breadcrumb: prva stavka je `from` (sanitizovan); ako počinje sa `/kalendar`, labela je „Kalendar rezervacija“, inače „Iznajmljivanja“. Poslednja stavka je `{oprema} — {korisnik}`.
- `h1` se fokusira jednom po iznajmljivanju kada podaci stignu; uz njega `RentalStateChip`, `OverdueIndicator` i, za aktivno u prekoračenju sa bar jednom ugroženom rezervacijom, `EndangeredIndicator`.
- Statistike: Trajanje (započeti minuti; „—“ za otkazano/isteklo), iznos („Trenutni iznos“ za aktivno, „Konačan iznos“ za završeno/zatvoreno, inače „Iznos“ sa „—“), Prekoračenje (samo kada postoji, uz „Oprema još nije vraćena“ ili „Vraćeno posle rezervisanog kraja“). Cena po satu je podnaslov iznosa: „{formatDinars(price)}/h iz trenutka rezervacije“.
- Leva kolona: Korisnik (ime, korisničko ime, telefon kao `tel:` link, email; „Nije unet“ kada nedostaje); Vreme i plaćanje (rezervisani opseg, stvarni početak/kraj, poziv na broj, status/način/datum plaćanja kao tri reda, napomena „Bez napomene“ i administrator „Nepoznat administrator“ za zatvoreno); Fotografije sa vraćanja (grid imenovanih dugmadi „Otvori fotografiju vraćanja N od M“ + kontrolisani `Modal` lightbox preko celog ekrana; zatvara se na X, Escape i klik na pozadinu, a fokus se vraća na sličicu; X ima `z-10` jer ga inače prekriva telo modala); Prijave problema (tabela Vreme, Prijavio, Status, Opis, Fotografija; prvih 5 uz „Prikaži sve (N)“, bez akcija).
- Desna kolona: Oprema (fotografija, naziv, tip, status, link „Otvori opremu“ bez `from`); Ugrožene rezervacije (samo aktivno u prekoračenju, isti `findEndangeredReservations` helper kao W11, link na svaku, tekst praznog stanja).
- Prazna stanja fotografija: aktivno/rezervisano „Nema fotografija dok korisnik ne vrati opremu.“; završeno/zatvoreno „Nema sačuvanih fotografija vraćanja.“
- Nema dugmadi za W15/W16/W14.
- Nije pronađeno: „Iznajmljivanje nije pronađeno“, opis i „Nazad na iznajmljivanja“ ka `fromPath` (default `/iznajmljivanja`; iz kalendara vodi na `/kalendar…` uz istu labelu).
- Route `error.tsx` (Next.js 16, prop `retry`): poruka iz `extractAppError`, „Pokušaj ponovo“ i „Nazad na iznajmljivanja“ uvek ka `/iznajmljivanja`.
- `sanitizeReturnPath` se izdvaja u `lib/return-path.ts` sa opcionim fallbackom; W6 zadržava `/`, W12 koristi `/iznajmljivanja`.

### W13 — kalendar rezervacija

- URL: `?prikaz=dan|nedelja&dan=YYYY-MM-DD&oprema=<id>`. `prikaz` default `dan`; `dan` default danas ako je radni dan, inače sledeći radni dan; nepostojeći `oprema` se odbacuje kada se opcije učitaju.
- Toolbar: `Segment` Dan/Nedelja, prethodni/sledeći (ikonice u `Tooltip`), labela datuma („Četvrtak, 3. 12. 2026.“ / „8.–12. 12. 2026.“), „Danas“, filter opreme, legenda (Rezervisano, Aktivno, Prekoračenje, Završeno, Zatvoreno).
- Promene koje pravi administrator (prikaz, period, „Danas“, oprema) koriste `push`; samo automatsko uklanjanje nepostojećeg `oprema` koristi `replace`, jednom po ID-ju.
- Dnevni prikaz: vremenska kolona 08–20 + kolona po svakom primerku iz `equipment` (redosled servera); blokovi su linkovi; preklapanja dobijaju trake, računate posebno za svaki primerak (svaka oprema je svoja kolona); vremenska kolona je sticky levo, a header sticky gore unutar scroll kontejnera. Region nosi ime naslova i labele perioda.
- Nedeljni prikaz: redovi opreme × kolone ponedeljak–petak; ćelija je lista blokova sortiranih po vremenu; semantička `<table>`.
- Blokovi:
  - Rezervisano: `reservedStart`–`reservedEnd`.
  - Aktivno: `reservedStart`–`reservedEnd`.
  - Aktivno u prekoračenju: od `reservedStart` do kraja tekućeg sata (`currentHourStart + 1 h`, klamp 20:00); za prošli dan do 20:00; za budući dan se ne prikazuje.
  - Završeno/zatvoreno: `reservedStart`–`ceil(min(actualEnd, reservedEnd))`.
  - Klamps 08:00–20:00; otkazano/isteklo se odbacuje.
  - Ugrožena rezervacija (isti `findEndangeredReservations` helper kao W11) ostaje u normalnoj „Rezervisano“ boji uz `TriangleExclamation` i `ring-warning`; nema zasebnog risk bloka.
- Boje: prekoračenje danger, aktivno accent, rezervisano neutralno, završeno success, zatvoreno warning; legenda uvek ima tekst.
- Učitavanje: prethodni podaci se zadržavaju samo za istu kombinaciju prikaz|prvi dan opsega|oprema; posle promene perioda ili filtera prikazuje se placeholder, nikad stari blokovi pod novom labelom. Filter opreme i kalendar imaju zasebne `QueryErrorBoundary` i zasebne retry brojače.
- `role="status"` najavljuje broj različitih iznajmljivanja u periodu.
- Vikend: „Subota i nedelja nemaju termine.“ + „Sledeći radni dan“.
- Nema rezervacija: „Nema rezervacija u izabranom periodu.“ + „Izaberi drugi dan/nedelju.“ Kada je izabrana oprema, njena kolona/red ostaje vidljiv uz istu kratku napomenu.
- `invalid_day` (parser ga ne proizvodi): „Izabrani dan nije ispravan.“ + „Izaberi drugi dan/nedelju.“
- Truncated: „Prikazano je najviše 500 iznajmljivanja u periodu, uz sva aktivna. Suzi filter opreme.“
- Blokovi vode na `/iznajmljivanja/[id]?from=<trenutni kalendar URL>`; W12 breadcrumb se vraća na isti prikaz.
- Nema prevlačenja, otkazivanja ni zatvaranja; kalendar je isključivo pregled.

### Seed

- `seedRentalItem` prima nova polja i upisuje ih samo kada postoje.
- `9007`: `marko_p` na Sony Alpha A7 IV, dva radna dana unazad 09:00–11:00, `actualEnd` 11:10, iznos po formuli, `paymentStatus: "paid"`, `paymentMethod: "card"`, `paidAt` istog dana posle vraćanja, dva `returnPhotoIds`.
- `9008`: `ivana_i` na Canon EOS R6 Mark II, četiri radna dana unazad 12:00–14:00, `actualEnd` 15:30, `state: "closed"`, `paymentStatus: "paid"`, `paymentMethod: "invoice"`, `paidAt` sledeći dan, `closeNote` i `closedBy` administrator.
- `9009`: `jelena_j` na Shure MV7, tri radna dana unapred 16:00–18:00, `state: "cancelled"`, `cancelReason: "user"`.
- `9010`: `marko_p` na Lenovo ThinkPad X1 Carbon, dva radna dana unazad 15:00–17:00, `state: "expired"`.
- Lookup seed opreme proširuje se QR kodovima za Shure MV7 i Lenovo ThinkPad X1 Carbon.
- Fotografije vraćanja se čuvaju samo za nedostajuće scenarije; ako `seedRentalItem` vrati `created: false`, novo-stvoreni blob se briše. `resetDevData` ih već čisti.
- Seed testovi očekuju 12 primeraka i 10 iznajmljivanja, uključujući nova polja i idempotentnost.

### Dokumentacija i granice

- `CONTEXT.md` je ažuriran: **Ugrožena rezervacija** i **Način plaćanja**.
- Nema novih npm zavisnosti; koriste se postojeći `@heroui/react`, `@heroui-pro/react` (`DataGrid`, `Segment`, `Modal`, `EmptyState`), `@gravity-ui/icons` i `convex/react`.
- Nema novog ADR-a: ADR 0001 ostaje nepromenjen jer upiti ne čitaju zidni sat; ADR 0003 se ne primenjuje jer nema klijentskih mutacija.
- Pravilo „ugrožava“ je domenska odluka i živi u `rentalMeta` + ovom specu; S6 mora da koristi isti helper.

## Testing decisions

### Šavovi i šta pokrivaju

- **`rentalMeta` / `time`:** čisti testovi prekoračenja (aktivno, završeno, zatvoreno), `endOfNextWorkingDay` preko prolećnog/jesenjeg DST prelaza, ugroženih rezervacija (isti dan, sledeći radni dan, vikend, rezervacija pre `overdue.reservedEnd` se ne broji) i srpske množine.
- **`rentalListRead`:** merge aktivnih i recent, dedupe po `_id`, filteri po stanju/plaćanju/opremi/korisniku, cap i `truncated`. Ovo je jedini čist šav za inače Convex-specifičnu selekciju indeksa; query testovi pokrivaju same grane indeksa.
- **`adminRentals`:** convex-test za auth, tačan poziv na broj (sa/bez `97`), sve filtere i kombinacije, merge aktivnih, prazne rezultate, `getDetail` za sva stanja i `null`, fotografije vraćanja, `closedByName`, ugrožene, prijave, kalendar dan/nedelja/vikend/isključenja/aktivno iz prethodnog dana/filter/`invalid_day`, `equipmentOptions`.
- **`rentals-table-registry`:** parse/build URL, allow-liste, aktivni filteri, konzistentnost kolona i filtera.
- **`rental-list`:** operativni sort, trenutni iznos aktivnog, fallback finalnog iznosa, prekoračenje, labela ugroženosti.
- **`rental-calendar`:** URL, default dan/vikend, week opseg i labela preko meseca/godine, blokovi (prekoračenje do kraja tekućeg sata, rani povratak zaokružen naviše, klamp 08–20, aktivno na prošlim danima), trake po primerku, ugroženost, DST.
- **`return-path`:** sanitizacija, fallback `/iznajmljivanja`, kontrolni karakteri (slučaj `"/\n/evil.example"` premešten iz `equipment-table-registry.test.ts`), `//` i `/\`.

### Prior art i komande

- Backend testovi prate `reservations.test.ts` i `equipment.test.ts` (convex-test, fiksno vreme u argumentima).
- Admin testovi prate `equipment-table-registry.test.ts` (čisti URL/registry testovi bez Reacta).
- Komande:
  - `bun --filter @bumerang/backend test`
  - `bun test apps/admin/lib`
  - `bun run typecheck`
  - `bun --filter @bumerang/admin lint`
  - `bun run build`
- Deployment: iz `packages/backend` prvo `npx convex dev --once` (`npx convex codegen` samo generiše tipove i ne zamenjuje funkcije na deploymentu, pa bi `convex run` pozvao staru verziju), zatim dva puta `npx convex run seed:seedDev '{}'`. Na postojećem dev deploymentu prvi prolaz vraća `rentalsCreated: 4`, drugi sve nule.
- UI: Lucy `inspect` nad novim admin fajlovima (0 errors) i ručni pregledač: W11 filteri/URL/back, W12 sve varijante i lightbox, W13 dan/nedelja/vikend/trake/linkovi, mobilni prikaz.

### Rezultat verifikacije

- Backend 105/105, admin lib 19/19, typecheck backend/admin/mobile, admin lint i `bun run build` prolaze.
- `inspect` je prijavio jednu grešku (`scope-not-mixed`: klijentski operativni sort nad serverskim prozorom od 500); prihvaćena je jer je to odluka ovog speca (server bira prozor sa svim aktivnima, klijent sortira po vremenu, `truncated` napomena), uz obrazloženu suppression.
- Ručni prolaz kroz pregledač našao je i ispravio tri greške koje testovi nisu hvatali: trake u dnevnom prikazu računate preko cele opreme umesto po primerku, gubljenje otkucanog teksta u W11 pretrazi i X u lightbox-u koji nije mogao da se klikne.
- Nisu provereni u pregledaču: retry posle route greške i napomena za više od 500 redova (seed ih ne izaziva); lista ugroženih rezervacija postoji samo kao prazno stanje u seedu, pravilo pokrivaju unit testovi.

## Van opsega

- W15 zatvaranje iznajmljivanja, W16 evidencija uplate, W9 promena statusa opreme, W10 redovne kontrole i obrada prijava problema (W14).
- Bilo kakva javna mutacija, promena šeme ili novi indeks.
- Paginacija W11 (ograničeno na 500 + napomena).
- Tamna tema, CSV izvoz, štampa kalendara i birač datuma (samo strelice i „Danas“).
- Push obaveštenja i cron poslovi.
- Višednevni termini; kalendar trenutno čita po `reservedStart` opsegu i to je zabeleženo ograničenje.
- Poznati nedostaci za kasnije: W12 ne prikazuje `cancelReason` i kolonu odluke za prijave problema; nazivi opreme u W11/W13 nisu linkovi; kolona Početak u W11 je uska pa se datum lomi u više redova.
