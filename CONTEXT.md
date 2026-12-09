# Bumerang

Sistem za iznajmljivanje tehničke opreme fakulteta od rezervacije i preuzimanja do vraćanja, obračuna, plaćanja i održavanja opreme.

## Jezik domena

### Uloge

**Korisnik**:
Student ili zaposleni fakulteta koji u mobilnoj aplikaciji pregleda katalog, rezerviše, preuzima, vraća i plaća opremu.
_Izbegavati_: Klijent, student, nalog

**Administrator**:
Ovlašćeno lice fakulteta čiji nalog postoji unapred i koje u veb aplikaciji vodi opremu, kontrole, iznajmljivanja, uplate i prijave problema.
_Izbegavati_: Operater, osoblje, moderator

### Oprema i kontrole

**Oprema (primerak)**:
Jedan konkretan fizički uređaj sa sopstvenom QR nalepnicom i istorijom koji se nikada ne briše iz sistema.
_Izbegavati_: Artikal, proizvod, model

**Tip opreme**:
Kategorija kojoj primerak pripada: kamera, mikrofon, laptop, projektor, stativ ili ostalo.
_Izbegavati_: Kategorija, vrsta

**Status opreme**:
Administratorsko stanje raspoloživosti primerka: Dostupna, Na održavanju ili Isključena. Trajno povlačenje opreme je status Isključena.
_Izbegavati_: Zauzetost, stanje opreme, aktivna oprema

**Zauzetost**:
Činjenica da je primerak rezervisan ili trenutno kod korisnika u određenom terminu; određuje se iz kalendara iznajmljivanja, a ne iz statusa opreme.
_Izbegavati_: Status "zauzeta"

**Redovna kontrola**:
Periodična fizička provera primerka na mestu za preuzimanje i vraćanje sa ishodom ispravna, na održavanje ili isključiti. Vraćanje opreme u status Dostupna takođe se beleži kao kontrola sa ishodom ispravna.
_Izbegavati_: Servis, pregled, popis

**Period kontrole**:
Broj kalendarskih dana (od 7 do 365) između dve redovne kontrole jednog primerka.
_Izbegavati_: Interval servisa

**Dospela kontrola**:
Stanje dostupnog primerka čiji je kalendarski rok sledeće kontrole u zoni Europe/Belgrade jednak današnjem danu ili je prošao.
_Izbegavati_: Zakasneli servis

**Istorija statusa**:
Hronološki zapis svih promena statusa jednog primerka sa vremenom, starim i novim statusom, razlogom i administratorom; prvi unos nastaje pri dodavanju opreme.
_Izbegavati_: Log promena, audit trag

**Mesto za preuzimanje i vraćanje**:
Jedina lokacija na fakultetu gde oprema stoji i gde se preuzima i vraća radnim danima od 08:00 do 20:00, označena stalnim QR kodom.
_Izbegavati_: Šalter, magacin, lokacija

### Rezervacije, iznajmljivanja i prijave

**Iznajmljivanje**:
Jedinstvena stavka koja prolazi kroz životni ciklus od rezervacije do završetka kroz stanja Rezervisano, Aktivno, Završeno, Zatvoreno, Otkazano i Isteklo.
_Izbegavati_: Narudžbina, pozajmica (kada se razdvaja od rezervacije)

**Predstojeća rezervacija**:
Iznajmljivanje u stanju Rezervisano čiji rezervisani kraj još nije prošao, uključujući rezervaciju čiji je termin u toku ali oprema još nije preuzeta; ulazi u ograničenje od najviše 5 rezervacija po korisniku.
_Izbegavati_: Aktivna rezervacija, buduća rezervacija

**Zamena primerka**:
Atomsko prebacivanje predstojeće rezervacije sa primerka koji trenutno kasni kod drugog korisnika na slobodan dostupan primerak istog tipa u istom terminu, po ceni novog primerka u trenutku zamene i bez promene poziva na broj.
_Izbegavati_: Nova rezervacija, prebukiranje

**Termin**:
Rezervisani vremenski raspon u celim satima unutar jednog radnog dana (ponedeljak do petak, poluotvoreni interval [08:00, 20:00) u zoni Europe/Belgrade), trajanja najmanje 1 sat, najviše 30 kalendarskih dana unapred.
_Izbegavati_: Slot, period najma

**Prozor za preuzimanje**:
Vremenski opseg u kojem korisnik sme da potvrdi preuzimanje ili prijavi problem pre preuzimanja: od sat pre rezervisanog početka, ali ne pre 08:00, do rezervisanog kraja (poluotvoren na kraju).
_Izbegavati_: Vreme dolaska

**Preuzimanje**:
Korisnikova potvrda, skeniranjem QR nalepnice sa primerka u prozoru za preuzimanje, da je uzeo opremu; prebacuje rezervaciju u Aktivno, a obračun teče od tog trenutka po vremenu servera, i kad je ranije od rezervisanog početka.
_Izbegavati_: Podizanje, check-in

**Vraćanje**:
Korisnikova potvrda, skeniranjem QR koda mesta za preuzimanje i vraćanje i sa 1 do 3 fotografije snimljene kamerom u radno vreme, da je opremu ostavio na mestu; završava iznajmljivanje sa konačnim iznosom.
_Izbegavati_: Predaja, check-out

**Produženje**:
Pomeranje rezervisanog kraja aktivnog iznajmljivanja u celim satima, pre rezervisanog kraja i najkasnije do 20:00, kada su sledeći sati tog primerka slobodni; cena po satu ostaje ista.
_Izbegavati_: Prolongiranje, nova rezervacija

**Trenutni iznos**:
Iznos koji bi korisnik platio da aktivno iznajmljivanje vrati u ovom trenutku, po istoj formuli kao konačan iznos.
_Izbegavati_: Trenutna cena, dug

**Konačan iznos**:
Iznos završenog ili zatvorenog iznajmljivanja: cena po satu puta broj započetih minuta od preuzimanja do vraćanja ili zatvaranja, podeljeno sa 60, zaokruženo na ceo dinar.
_Izbegavati_: Cena (cena je po satu), račun

**Prethodnik**:
Korisnik koji konkretan primerak opreme trenutno ima ili ga je poslednji imao pre posmatrane rezervacije.
_Izbegavati_: Prethodni zakupac

**Prekoračenje**:
Stanje aktivnog iznajmljivanja koje je prešlo svoj rezervisani kraj; za korisnika u tom stanju kaže se da kasni.
_Izbegavati_: Kazneni period, blokada

**Ugrožena rezervacija**:
Rezervacija iste opreme u stanju Rezervisano koja počinje posle rezervisanog kraja iznajmljivanja u prekoračenju, a pre kraja sledećeg radnog dana; njen korisnik dobija upozorenje da prethodnik kasni.
_Izbegavati_: Rizična rezervacija, blokirana rezervacija

**Zatvaranje iznajmljivanja**:
Administratorov završetak aktivnog iznajmljivanja u prekoračenju, sa obaveznom napomenom koju vidi i korisnik i izborom statusa opreme; obračun ide do trenutka zatvaranja, a stanje postaje Zatvoreno, bez fotografija.
_Izbegavati_: Prinudno vraćanje, storniranje, zatvaranje rezervacije

**Status plaćanja**:
Oznaka izmirenja završenog ili zatvorenog iznajmljivanja: Neplaćeno ili Plaćeno; ne menja stanje iznajmljivanja.
_Izbegavati_: Stanje duga

**Način plaćanja**:
Kako je iznajmljivanje izmireno: karticom, predračunom ili bez naplate kada je iznos 0 din.
_Izbegavati_: Metod plaćanja, tip uplate

**Poziv na broj**:
Jedinstvena referenca po modelu 97 za jedno iznajmljivanje, dodeljena pri kreiranju rezervacije, preko koje se prepoznaje uplata po predračunu.
_Izbegavati_: Broj fakture, broj transakcije

**Prijava problema**:
Korisnički izveštaj sa opisom i fotografijom o oštećenju ili nedostajućem primerku, u stanju Nova ili Obrađena (sa odlukom bez mera, na održavanje ili isključiti); sama prijava ne menja status opreme.
_Izbegavati_: Tiket, reklamacija, incident

**Slobodna oprema**:
Primerak koji u datom trenutku nema aktivno iznajmljivanje niti drugu rezervaciju čiji je termin u toku; samo slobodna oprema može da se preuzme i samo za nju stiže obaveštenje da je preuzimanje moguće.
_Izbegavati_: Dostupna oprema (Dostupna je status opreme)

### Obaveštenja i istorija

**Obaveštenje**:
Poruka sistema korisniku o događaju u vezi sa njegovom rezervacijom, iznajmljivanjem ili uplatom, sa tekstom i vremenom; ostaje u listi u aplikaciji i nepročitano je dok ga korisnik ne otvori.
_Izbegavati_: Notifikacija, poruka, alert

**Istorija**:
Stavke korisnika koje više nisu u toku, u stanjima Završeno, Zatvoreno, Otkazano i Isteklo.
_Izbegavati_: Arhiva, prošle rezervacije
