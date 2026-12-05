# Zadatak 1: Analiza korisničkih zahteva iz ugla razvoja korisničkog interfejsa

- Predmet: Programiranje korisničkih interfejsa, 13M111PKI
- Školska godina: 2026/2027
- Student: Adnan Crnovršanin
- Broj indeksa: 3521/26

## 1. Cilj

Sistem vodi iznajmljivanje tehničke opreme fakulteta od rezervacije do vraćanja. Korisnik u mobilnoj aplikaciji bira opremu, rezerviše termin, preuzima opremu, prati trajanje i iznos, vraća opremu uz fotografije i plaća iznos karticom ili po predračunu. Administrator u veb aplikaciji vodi opremu i njene redovne kontrole, prati sva iznajmljivanja i uplate i odlučuje o prijavljenim problemima.

Sistem rešava tri problema. Prvi je dvostruko izdavanje iste opreme. Kalendar ga sprečava, jer ne dozvoljava da se termini iste opreme preklapaju. Drugi je nejasan obračun i naplata. Sistem sam beleži početak i kraj korišćenja, računa iznos i vodi da li je plaćen. Treći je to što niko nema dokaz u kakvom je stanju oprema vraćena, pa je fotografija pri vraćanju obavezna.

## 2. Opseg

U opseg ulaze 32 funkcionalnosti, podeljene na dve aplikacije.

Mobilna aplikacija, 16 funkcionalnosti za ulogu Korisnik:

1. Registracija
2. Prijava
3. Odjava
4. Izmena profila
5. Promena lozinke
6. Katalog opreme
7. Detalji opreme i kalendar
8. Rezervacija
9. Moje rezervacije, otkazivanje i zamena primerka
10. Potvrda preuzimanja
11. Aktivno iznajmljivanje i produženje
12. Vraćanje opreme
13. Plaćanje
14. Istorija iznajmljivanja
15. Obaveštenja
16. Prijava problema

Veb aplikacija, 16 funkcionalnosti za ulogu Administrator:

1. Prijava
2. Odjava
3. Izmena profila
4. Promena lozinke
5. Pregled opreme
6. Detalj opreme i istorija statusa
7. Dodavanje opreme
8. Izmena opreme
9. Promena statusa opreme
10. Redovna kontrola opreme
11. Pregled iznajmljivanja
12. Detalj iznajmljivanja
13. Kalendar rezervacija
14. Prijave problema
15. Zatvaranje iznajmljivanja
16. Evidencija uplate

Navedene funkcionalnosti uključuju i QR potvrdu preuzimanja i vraćanja, push obaveštenja sa podsetnicima, produženje iznajmljivanja, pretragu opreme po slobodnom terminu, plaćanje karticom u Stripe test režimu i predračun sa NBS IPS QR kodom.

Van opsega je šesnaest stavki:

1. Pravo terećenje kartice. Plaćanje karticom radi samo u Stripe test režimu, jer Stripe ne podržava naloge iz Srbije, a projekat ne ide u produkciju.
2. Automatska provera uplata po predračunu. Sistem nema vezu sa bankom, pa uplatu evidentira administrator.
3. Skidanje iznosa sa studentskog računa u sistemu eStudent. Za to bi trebao pristup sistemu fakulteta, a ovaj projekat ga nema.
4. Povraćaj novca i delimične uplate.
5. Depozit pri preuzimanju opreme. Depozit bi tražio povraćaj novca posle svakog iznajmljivanja, a stanje opreme već dokazuju fotografije pri vraćanju, prijave sledećeg korisnika i redovne kontrole.
6. Oporavak zaboravljene lozinke.
7. Administratorsko upravljanje korisničkim nalozima.
8. Kazne za kašnjenje i nepreuzimanje.
9. Praćenje statusa prijave problema u mobilnoj aplikaciji.
10. Email i SMS obaveštenja.
11. Čet sa administratorom.
12. LLM predlozi termina i opisa prijave.
13. Brisanje sopstvenog naloga.
14. Planirano održavanje unapred. Administrator menja status kad oprema stvarno ide na održavanje.
15. Izmena termina rezervacije. Korisnik menja termin tako što otkaže rezervaciju i napravi novu.
16. Višejezičnost interfejsa.

## 3. Korisnici i uloge

Sistem ima dve uloge. Svaka uloga ima svoju aplikaciju, a nalog jedne uloge ne radi u aplikaciji druge. Obe aplikacije rade nad istim podacima, kako kaže pretpostavka 45.

Korisnik koristi mobilnu aplikaciju i registruje se sam, fakultetskim emailom. Menja svoje podatke i lozinku. Pretražuje katalog dostupne opreme, i po slobodnom terminu, i vidi kalendar slobodnih i zauzetih termina, bez imena drugih korisnika. Rezerviše termin i otkazuje rezervaciju dok je ne preuzme. Kad prethodnik kasni, može da pređe na drugi primerak. Preuzimanje potvrđuje skeniranjem QR koda sa uređaja. Prati aktivno iznajmljivanje i može da ga produži. Opremu vraća na mestu za preuzimanje i vraćanje, uz QR kod mesta i fotografije. Završeno iznajmljivanje plaća karticom ili preuzima predračun za uplatu. Pregleda svoju istoriju. Prima obaveštenja i podsetnike. Prijavljuje problem iz svog iznajmljivanja, ili pre preuzimanja kad oprema nije na mestu ili je oštećena. Ne može da menja opremu, tuđe rezervacije ni status prijava.

Administrator koristi veb aplikaciju. Njegov nalog postoji unapred, a registracije za administratora nema. Menja svoje podatke i lozinku, dodaje i menja opremu i menja njen status. Vidi sva iznajmljivanja sa podacima o korisniku, vremenima, konačnim obračunom, fotografijama sa vraćanja i statusom plaćanja. Uplate po predračunu evidentira ručno. Pregleda kalendar svih rezervacija i odlučuje o prijavljenim problemima. Za svaku opremu vidi istoriju promena statusa i kontrola, a opremu kojoj je kontrola dospela kontroliše i beleži ishod. Iznajmljivanje koje je prekoračilo kraj može da zatvori, na primer kad je oprema izgubljena. Ne rezerviše i ne preuzima opremu, ne briše opremu i ne upravlja tuđim nalozima.

## 4. Ograničenja i pretpostavke

### 4.1 Ograničenja

Ograničenja od 1 do 8 dolaze iz teksta zadatka. Ograničenja od 9 do 14 sam uveo ja. To su definicije stanja i statusa plaćanja, provere unosa i zahtev za mobilni uređaj, bez kojih opisi funkcionalnosti ne bi bili precizni.

1. Sve funkcionalnosti sistema moraju da budu potpuno operativne, i u mobilnoj i u veb aplikaciji.
2. Termini iste opreme se ne preklapaju.
3. Korisnik potvrđuje preuzimanje najranije jedan sat pre rezervisanog početka.
4. Vreme korišćenja teče od potvrde preuzimanja do evidentiranja vraćanja.
5. Pri vraćanju opreme korisnik mora da priloži fotografiju. Bez fotografije sistem ne završava iznajmljivanje.
6. Korisnik prijavljuje problem kratkim opisom i fotografijom. Prijava ne menja status opreme. O statusu odlučuje administrator.
7. Mobilna aplikacija prima samo naloge sa ulogom Korisnik, a veb aplikacija samo naloge sa ulogom Administrator.
8. Korisnik dobija obaveštenja unutar aplikacije o početku i o završetku iznajmljivanja.
9. Sistem vodi rezervaciju i iznajmljivanje kao jednu stavku koja menja stanje. Stanja su Rezervisano, Aktivno, Završeno, Zatvoreno, Otkazano i Isteklo. Iz stanja Rezervisano stavka prelazi u Aktivno, Otkazano ili Isteklo, a iz stanja Aktivno u Završeno ili Zatvoreno.
10. Oprema ima status Dostupna, Na održavanju ili Isključena. Na održavanju znači da je oprema na servisu ili popravci. Isključena znači da je van upotrebe iz drugog razloga, privremeno, na primer dok se ne nađe izgubljen uređaj, ili trajno. Status menja samo administrator. Korisnik u katalogu vidi i rezerviše samo opremu sa statusom Dostupna. Zauzetost nije status, nego se čita iz kalendara.
11. Prijava problema je Nova dok je administrator ne obradi. Posle toga je Obrađena, sa jednom od tri odluke, a to su bez mera, na održavanje i isključiti.
12. Provere unosa važe u obe aplikacije. Ime i prezime su obavezni. Telefon ima od 9 do 15 cifara, sa opcionim znakom + na početku. Email ima deo pre znaka @ i domen posle njega, a sistem ne proverava kako izgleda deo pre znaka @. Korisničko ime ima od 3 do 20 znakova, od slova, cifara i donje crte. Cena po satu je ceo broj veći od 0. Period kontrole je ceo broj od 7 do 365 dana. Fotografija izabrana iz datoteka ili galerije je JPG ili PNG. Svaka fotografija ima najviše 5 MB. Razlog promene statusa i napomena pri zatvaranju iznajmljivanja imaju od 5 do 200 znakova. Napomena kontrole ima najviše 200 znakova, a kad oprema ide na održavanje ili se isključuje, od 5 do 200 znakova. Datum uplate nije u budućnosti ni pre završetka iznajmljivanja.
13. Mobilna aplikacija traži mobilni uređaj sa kamerom i internet vezom. Korisnik preuzimanje i vraćanje potvrđuje QR kodom i fotografijama, a podaci su na serveru.
14. Završeno i zatvoreno iznajmljivanje ima i status plaćanja, Neplaćeno ili Plaćeno. Status plaćanja ne menja stanje iznajmljivanja. Plaćeno postaje kad Stripe potvrdi plaćanje karticom ili kad administrator evidentira uplatu po predračunu.

### 4.2 Pretpostavke

Zadatak u ovim tačkama nije potpun, pa praznine popunjavam svojim odlukama. Uz svaku odluku pišem zašto sam je doneo.

#### Termini i rezervacije

1. Rezervacija je u celim satima, radnim danom od ponedeljka do petka, unutar jednog dana, između 08:00 i 20:00, i traje najmanje 1 sat. Praznike ne vodim posebno. Cena je po satu, a fakultet izdaje opremu u radno vreme, pa sam radni dan podelio na 12 termina od po jedan sat.
2. Početak rezervacije je u budućnosti, najviše 30 dana unapred. Granica od 30 dana daje kalendaru jasan kraj, a niko ne može da blokira opremu mesecima unapred.
3. Korisnik u kalendaru vidi samo da li je termin slobodan ili zauzet. Imena ne prikazujem zbog privatnosti drugih korisnika.
4. Korisnik može da rezerviše različitu opremu u istom terminu. Kamera i mikrofon obično idu zajedno, i bilo bi besmisleno da ih sistem razdvaja.
5. Korisnik može imati najviše 5 predstojećih rezervacija. Dok ima iznajmljivanje u prekoračenju, ne može da pravi nove rezervacije ni da produži iznajmljivanje. Može da preuzme opremu koju je već rezervisao i da zameni primerak u postojećoj rezervaciji, jer zamena nije nova rezervacija, nego ista rezervacija na drugom uređaju. Granicu od 5 uvodim da jedan korisnik ne bi zauzeo svu opremu unapred. Kašnjenje ne treba da donese nove obaveze, ali ni da blokira termin koji je korisnik već dobio, jer bi oprema tada stajala uzalud.
6. Korisnik otkazuje rezervaciju dok je u stanju Rezervisano, a sistem tada oslobađa termin. Bez otkazivanja bi nepreuzeti termini ostajali zauzeti.
7. Dok prethodni korisnik kasni, korisnik može da prebaci rezervaciju na slobodan primerak istog tipa u istom terminu, po ceni tog primerka u trenutku zamene. Tako ne gubi termin zbog tuđeg kašnjenja. Tip je namerno grub filter. Korisnik sam bira sa liste i uz svaki primerak vidi naziv, fotografiju, cenu po satu i novu procenu, pa u tipu ostalo može da dobije i sasvim različite uređaje i sam odluči. Strožu proveru, na primer po modelu, nisam uveo, jer bi tražila podatak o zamenljivosti koji zadatak ne pominje.

#### Preuzimanje i vraćanje

8. Preuzimanje je moguće najranije sat pre početka rezervacije, ali ne pre 08:00, i samo dok je oprema u tom trenutku slobodna, kako kaže tačka 10. Mesto za preuzimanje i vraćanje je dostupno tek od 08:00.
9. Preuzimanje je moguće najkasnije do rezervisanog kraja. Tako rezervacija koju niko nije preuzeo ima jasan kraj.
10. Preuzimanje je moguće samo ako je oprema u tom trenutku slobodna. To znači da nema aktivnog iznajmljivanja te opreme i da nema druge rezervacije te opreme koja je u toku, čak i ako je njen korisnik još nije preuzeo. Bez ovog pravila bi rano preuzimanje ulazilo u tuđi termin. Na primer, korisnik sa rezervacijom od 9 do 10 dođe u 9:05, a opremu je u 9:00 već odneo korisnik čiji termin počinje u 10. Prethodnik je u ovom dokumentu korisnik koji tu opremu ima, ili ju je poslednji imao, pre date rezervacije. Kad prethodnik kasni, sledeći korisnici te opreme dobijaju upozorenje i mogu da pređu na slobodan primerak istog tipa ili da otkažu. Može se desiti da zbog kašnjenja prethodnika oprema nije slobodna u nekom delu rezervisanog termina, a sledeći korisnik je ne preuzme. Tada sistem po isteku termina prebacuje njegovu rezervaciju u Otkazano, sa razlogom oprema nije vraćena. Isto važi i kad prethodnik vrati opremu usred tog termina. Ne prebacujem je u Isteklo, jer taj korisnik nije kriv.
11. Rezervacija koja nije preuzeta do rezervisanog kraja, iako je oprema bila slobodna tokom celog termina, prelazi u Isteklo, bez naplate. Sistem naplaćuje samo korišćenje, a kazne su van opsega.
12. Oprema stoji na jednom mestu za preuzimanje i vraćanje na fakultetu. Mesto je dostupno u radno vreme i ima pokrivenost mrežom fakulteta. Tako korisnik zna gde da ide, a preuzimanje i vraćanje ionako traže vezu sa serverom.
13. Predaja i prijem opreme idu bez administratora. Korisnik preuzimanje potvrđuje skeniranjem QR nalepnice sa uređaja, a vraćanje skeniranjem QR koda na mestu za preuzimanje i vraćanje i fotografijama. Zadatak kaže da korisnik sam potvrđuje preuzimanje i vraćanje, pa mi je trebao neki dokaz. QR nalepnica dokazuje da je korisnik uzeo baš taj uređaj, a QR kod mesta da je pri vraćanju bio na fakultetu. Taj dokaz nije potpun, jer stalni QR kod mesta može da se fotografiše i kasnije skenira sa slike. Zato uz njega tražim i fotografije opreme ostavljene na mestu, a opremu koja nije vraćena otkriva prijava sledećeg korisnika. Krađu aplikacija ne može fizički da spreči, ali se uvek zna ko je opremu poslednji imao.
14. Vraćanje traži od 1 do 3 fotografije, snimljene kamerom u trenutku vraćanja. Izbor iz galerije nije moguć, jer fotografija iz galerije može biti stara i onda ništa ne dokazuje. Jedna fotografija je dovoljna, a tri pokrivaju opremu iz više uglova.
15. Ako korisnik vrati opremu ranije, sistem oslobađa ostatak termina. Nema smisla da oprema stoji prazna u zauzetom terminu.
16. Pre rezervisanog kraja korisnik može da produži aktivno iznajmljivanje u celim satima, najkasnije do 20:00, ako su sledeći sati te opreme slobodni. Produženje nije moguće u prekoračenju, ni dok korisnik kasni sa vraćanjem druge opreme, kako kaže tačka 5. Hoću da korisnik kome treba više vremena produži na vreme, umesto da kasni. Produženje proverava slobodne sate, pa nikoga ne blokira. Prekoračenje ne može naknadno da postane produženje.
17. Korisnik može da prijavi problem iz rezervacije pre potvrde preuzimanja, kad oprema nije na mestu ili je oštećena. Sistem tu prijavu vezuje i za poslednje prethodno iznajmljivanje te opreme. Sledeći korisnik prvi vidi da li je prethodnik zaista vratio opremu i u kakvom stanju, a prijava ga štiti od tuđe štete.

#### Obračun

18. Iznos je cena po satu puta broj započetih minuta, podeljeno sa 60, zaokruženo na najbliži ceo dinar. Zadatak traži obračun po vremenu korišćenja i prikaz trenutnog iznosa. Uzeo sam minut, jer je to najmanja jedinica koju korisnik vidi na satu.
19. Važi cena iz trenutka rezervacije, odnosno iz trenutka zamene primerka po tački 7. Kasnija izmena cene ne menja postojeće rezervacije. Korisnik plaća cenu koju je video kad je rezervisao.
20. Ako korisnik ne vrati opremu do rezervisanog kraja, iznajmljivanje ostaje aktivno i obračun teče dalje. Korisnik i administrator vide oznaku prekoračenja. To stanje u dokumentu zovem prekoračenje, a za korisnika u njemu kažem da kasni. Zadatak vezuje cenu za stvarno vreme korišćenja, a ne za rezervisano.
21. Vraćanje je moguće samo radnim danom od 08:00 do 20:00, kad je mesto za preuzimanje i vraćanje dostupno. Obračun kašnjenja teče i van radnog vremena, pa ko ne vrati opremu u petak do 20:00 plaća vreme do vraćanja u ponedeljak. Podsetnike o kašnjenju sistem van radnog vremena ne šalje. Znam da 60 sati za vikend zvuči strogo. Ipak, to nije kazna, nego cena vremena koje je oprema stvarno provela kod korisnika, i noću i vikendom. Podsetnik u vreme kad vraćanje nije moguće ništa ne bi promenio.
22. Sve vremenske provere i obračun rade po vremenu servera, a ne po satu na telefonu. Inače bi korisnik pomeranjem sata mogao da preuzme opremu ranije ili da smanji iznos.

#### Plaćanje

23. Iznajmljivanje se plaća tek kad se završi, jer se tada zna konačan iznos. Završeno i zatvoreno iznajmljivanje dobija status Neplaćeno, a korisnik plaća ceo iznos odjednom. Iznajmljivanje čiji je iznos 0 din, na primer minut korišćenja jeftine opreme, sistem odmah označava kao Plaćeno. Zadatak vezuje cenu za stvarno vreme korišćenja, pa plaćanje unapred ne bi imalo tačan iznos. Delimične uplate bi komplikovale evidenciju, a ništa ne donose.
24. Korisnik bira da li plaća karticom ili po predračunu. Karticu plaća preko Stripe-a, u test režimu. Aplikacija otvara Stripe stranicu za plaćanje, korisnik tamo unosi podatke kartice, a Stripe javlja serveru ishod. Aplikacija podatke kartice ne vidi i ne čuva. Test režim sam izabrao jer Stripe ne podržava naloge iz Srbije, a projekat ne ide u produkciju. U njemu se prave kartice ne terete, a za demonstraciju služe Stripe test kartice. Podatke kartice namerno prepuštam Stripe-u, jer sistem koji ih ne dodiruje ne može ni da ih izgubi.
25. Predračun je PDF dokument sa podacima za uplatnicu, a to su primalac, račun primaoca, iznos, model i poziv na broj i svrha uplate. Uz njih je NBS IPS QR kod, koji korisnik skenira u aplikaciji svoje banke, sa oznakom NBS IPS QR pored koda, kako traži Narodna banka Srbije. Poziv na broj je po modelu 97 i jedinstven za svako iznajmljivanje, pa administrator po njemu prepoznaje uplatu. Račun primaoca u predračunu je izmišljen i označen kao primer, da niko ne uplati pravi novac na račun fakulteta. Pretpostavljam da fakultet novac prima uplatom na svoj račun, kao školarinu i prijave ispita, a ne gotovinom na šalteru. QR kod korisniku štedi prekucavanje podataka u nalog.
26. Uplatu po predračunu evidentira administrator kad vidi da je stigla na račun fakulteta, jer sistem nema vezu sa bankom. Plaćanje karticom sistem evidentira sam. Kad je iznajmljivanje plaćeno, predračun za njega više ne važi. Ako po predračunu stigne uplata za već plaćeno iznajmljivanje ili uplata pogrešnog iznosa, administrator to rešava sa korisnikom van sistema, jer su povraćaj novca i delimične uplate van opsega.
27. Korisnik čije je iznajmljivanje neplaćeno duže od 7 dana od završetka ne može da pravi nove rezervacije dok ga ne plati. Već dodeljene rezervacije može da preuzme, kao i kod kašnjenja u tački 5. Petog dana posle završetka sistem ga podseća na neplaćen iznos. Uplatnici treba nekoliko dana da stigne, a administratoru da je evidentira, pa sedam dana ostavlja dovoljno vremena. Bez granice bi korisnik mogao da gomila dug.

#### Oprema

28. Svaka stavka opreme je jedan fizički primerak. Više istih uređaja vodim kao posebne stavke, na primer Laptop Dell 1 i Laptop Dell 2. Termin se vezuje za konkretan uređaj, i samo tako zabrana preklapanja ima smisla.
29. Sistem generiše QR kod kad administrator doda opremu, a administrator ga štampa i lepi na uređaj. Mesto za preuzimanje i vraćanje ima jedan stalni QR kod, koji je deo početnog skupa podataka. Bez nalepnice nema preuzimanja, pa svaki uređaj mora da je dobije odmah.
30. Kad administrator promeni status opreme iz Dostupna u Na održavanju ili Isključena, sistem otkazuje sve rezervacije te opreme u stanju Rezervisano, i one čiji je termin već počeo, i obaveštava korisnike. Aktivno iznajmljivanje se završava normalno, ali korisnik više ne može da ga produži. Inače bi korisnik došao po opremu koje nema.
31. Administrator ne briše opremu. Trajno povlačenje je status Isključena. Tako istorija iznajmljivanja ostaje cela.
32. Svaka promena statusa opreme ima razlog. Sistem je upisuje u istoriju statusa te opreme, sa vremenom i administratorom, a prvu stavku istorije upisuje pri dodavanju opreme. Zadatak traži praćenje opreme i tokom održavanja, a sam status ne kaže zašto je i koliko dugo oprema bila van upotrebe.
33. Svaka oprema ima period kontrole u danima, od 7 do 365, koji administrator unosi pri dodavanju i menja pri izmeni opreme. Kontrola je dospela kad od poslednje kontrole, ili od dodavanja opreme, prođe ceo period. Na kontroli administrator proverava da je oprema na mestu i ispravna, pa kontrola služi i kao popis. Zadatak traži praćenje opreme tokom korišćenja i održavanja, a prijave korisnika pokrivaju samo opremu koju neko iznajmljuje. Opremu koju mesecima niko ne uzme inače niko ne bi ni proverio. Period je po opremi, jer se kamera troši brže od stativa.
34. Kontrola je moguća samo dok oprema ima status Dostupna i nije kod korisnika. Ako je oprema kod korisnika kad kontrola dospe, ostaje na spisku dok se ne vrati. Dospela kontrola ne blokira rezervacije, jer administrator sam bira kad će kontrolisati opremu, a blokada bi korisnicima otkazivala termine zbog posla koji nije njihov. Kad administrator vrati opremu sa održavanja ili iz isključenja u status Dostupna, sistem to beleži i kao kontrolu sa ishodom ispravna, jer administrator opremu tada proverava pre vraćanja u upotrebu. Oprema sa statusom Na održavanju ili Isključena nije na spisku za kontrolu.

#### Prijave i kontrola

35. Problem prijavljuje korisnik iz svog aktivnog ili završenog iznajmljivanja. Može i iz rezervacije, pre potvrde preuzimanja, u vremenskom prozoru za preuzimanje, od sat pre početka, ali ne pre 08:00, do rezervisanog kraja. Opis ima od 10 do 300 znakova, a fotografija je jedna, i oba su obavezna. Uz rezervaciju korisnik fotografiju snima kamerom, kao pri vraćanju, a uz iznajmljivanje može i da je izabere iz galerije. Prijavu podnosi neko ko je opremu imao u rukama, ili je došao po nju i nije je našao ili ju je zatekao oštećenu. Kratak opis ili prijava bez fotografije administratoru ne daju ništa za odluku. Fotografija pre preuzimanja dokazuje stanje opreme u tom trenutku, pa ne sme biti stara. Problem sa iznajmljenom opremom korisnik ponekad uoči tek kasnije, pa tu dozvoljavam i galeriju.
36. Administrator vidi broj novih prijava problema, broj iznajmljivanja u prekoračenju i broj opreme kojoj je kontrola dospela čim se prijavi na sistem i svaki put kad otvori pregled opreme ili listu prijava. Zadatak traži brzu reakciju na prijave, kašnjenje ugrožava sledeće korisnike, a dospela kontrola se lako zaboravi.
37. Administrator može da zatvori aktivno iznajmljivanje koje je prekoračilo rezervisani kraj. Upisuje obaveznu napomenu i u istom koraku bira status opreme. Obračun tada ide do trenutka zatvaranja, a stanje postaje Zatvoreno. Bez ovoga bi izgubljena ili nevraćena oprema zauvek ostala u aktivnom iznajmljivanju, sa iznosom koji raste bez kraja. Status tražim u istom koraku, jer sistem ne zna da li je oprema fizički tu, a sledeći korisnici bi inače dobili obaveštenje da je preuzimanje moguće.

#### Nalozi i pristup

38. Nalog sa ulogom Korisnik ima email na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs, i pri registraciji i pri izmeni emaila. Za korisnika sistem proverava samo domen, a deo adrese pre znaka @ ne proverava. Studentske adrese na ETF-u ne počinju imenom, nego inicijalima, godinom upisa i brojem indeksa, pa bi provera imena odbila ispravne adrese. Za administratora sistem proverava samo da adresa ima deo pre znaka @ i domen posle njega. Sistem ne potvrđuje da adresa zaista pripada korisniku, jer slanje emaila nije u opsegu. Oprema je namenjena zaposlenima i studentima fakulteta, a domen je najjednostavniji filter koji sistem može da proveri sam.
39. Korisničko ime i email su jedinstveni, a korisničko ime ne može da se promeni. Po korisničkom imenu se nalog prepoznaje u evidenciji. Dva naloga sa istim emailom ne bi mogla da se razlikuju kad neko kontaktira korisnika.
40. Administratorski nalog postoji unapred, a registracija administratora ne postoji. Administratora postavlja fakultet.
41. Lozinka ima najmanje 8 znakova, a promena lozinke traži i trenutnu lozinku. Kratku lozinku je lako pogoditi. Trenutna lozinka sprečava da neko sa tuđeg otključanog telefona ili računara promeni lozinku.
42. Interfejs je na srpskom jeziku, latinicom, jer su korisnici studenti i zaposleni fakulteta.

#### Obaveštenja i istorija

43. Svako obaveštenje stiže kao push obaveštenje na telefon i ostaje u listi u aplikaciji. Ako korisnik ne dozvoli push, obaveštenja stižu samo u listu. Pored obaveštenja o početku i kraju iznajmljivanja, koja traži zadatak, uvodim podsetnike i upozorenja. Pun spisak je u funkcionalnosti Obaveštenja. Za vreme slanja važe dva pravila. Obaveštenje da je preuzimanje moguće stiže tek kad je oprema stvarno slobodna, inače bi korisnik došao po opremu koju mu sistem ne bi dao. Upozorenje da prethodnik kasni stiže odmah samo za rezervacije za danas i sutra, a za kasnije tek kad počne vreme za preuzimanje, da korisnik ne dobija obaveštenja nedeljama unapred. Push sam uveo jer korisnik obaveštenje koje je samo u listi ne vidi dok ne otvori aplikaciju, a treba da sazna za promenu pre nego što zakasni ili dođe uzalud.
44. Istorija korisnika prikazuje i otkazane i istekle rezervacije, sa stanjem, ali bez trajanja i iznosa. Korisnik kome je rezervacija istekla ili otkazana inače ne bi imao nikakav trag o njoj.

#### Sistem i podaci

45. Sistem ima jedan server sa bazom podataka, a mobilna i veb aplikacija su njegovi klijenti, bez sopstvenih kopija podataka. Korisnik i administrator moraju da vide isto stanje iste opreme, a to je sa dve odvojene lokalne kopije teško obezbediti. Zadatak bazu ne zahteva, ali je ni ne zabranjuje.
46. Sistem kreće od pripremljenog početnog skupa podataka, sa opremom, administratorskim nalogom i primerima iznajmljivanja i prijava. Administratorski nalog ne nastaje registracijom, a sistem bez opreme i primera ne može ni da se prikaže ni da se proveri.
47. Bez veze sa serverom sistem ne izvršava nijednu akciju i kaže korisniku da veze nema. Tako se ništa ne beleži napola, na primer vraćanje bez kraja obračuna.

## 5. Tok korišćenja

### Tok 1, korisnik iznajmljuje kameru

1. Korisnik se prijavi u mobilnu aplikaciju svojim korisničkim imenom i lozinkom. Otvara se katalog.
2. U katalogu filtrira tip kamera i otvara detalje jedne kamere.
3. U kalendaru bira sutrašnji radni dan i vidi slobodne i zauzete termine.
4. Rezerviše termin od 10 do 13. Kamera košta 300 din po satu, pa sistem prikazuje procenu od 900 din i dodaje rezervaciju u njegovu listu rezervacija, u stanju Rezervisano.
5. Sutradan u 9:00 korisnik dobija obaveštenje da je preuzimanje moguće. Prethodni korisnik je kameru vratio pre 9:00, a termin od 9 do 10 niko nije rezervisao, pa je kamera slobodna.
6. U 9:40 dolazi po kameru, u listi rezervacija bira rezervaciju i skenira QR nalepnicu sa kamere.
7. Sistem beleži početak u 9:40, stanje postaje Aktivno i korisnik dobija obaveštenje o početku iznajmljivanja.
8. Tokom korišćenja korisnik otvara aktivno iznajmljivanje i vidi trajanje i trenutni iznos.
9. U 12:00 stiže podsetnik da do kraja termina ima još sat vremena, uz ponudu produženja. Korisniku ne treba više vremena, pa produženje ne koristi.
10. U 12:50 korisnik donosi kameru na mesto za preuzimanje i vraćanje, bira vraćanje, skenira QR kod mesta i kamerom snima dve fotografije.
11. Sistem beleži kraj u 12:50. Korišćenje je trajalo 190 minuta, pa je konačan iznos 300 × 190 / 60 = 950 din. Stanje postaje Završeno.
12. Sistem prikazuje konačan iznos od 950 din, šalje obaveštenje o završetku iznajmljivanja i nudi plaćanje.
13. Korisnik bira plaćanje karticom. Na Stripe stranici unosi test karticu i potvrđuje. Status plaćanja postaje Plaćeno i stiže obaveštenje o uplati.
14. Iznajmljivanje se pojavljuje u istoriji sa trajanjem 3 h 10 min, ukupnom cenom 950 din i statusom Plaćeno.

### Tok 2, administrator šalje mikrofon na održavanje

1. Administrator se prijavi u veb aplikaciju. Otvara se pregled opreme.
2. Otvara prijave problema. Nove prijave su prve u listi.
3. Otvara novu prijavu za mikrofon, čita opis i gleda fotografiju.
4. Iz prijave otvara povezano iznajmljivanje i pregleda fotografije sa vraćanja.
5. Za prijavu bira odluku na održavanje.
6. Sistem prikazuje da će otkazati 2 rezervacije tog mikrofona.
7. Administrator potvrđuje.
8. Mikrofon dobija status Na održavanju, a prijava postaje Obrađena.
9. Obe rezervacije prelaze u stanje Otkazano, a oba korisnika dobijaju obaveštenje o otkazivanju.

## 6. Opis funkcionalnosti

Za svaku funkcionalnost važi i greška bez veze sa serverom iz pretpostavke 47. Sistem tada ne izvršava akciju i kaže da veze nema. Tu grešku ponavljam u opisima samo gde ima posebne posledice, pa "Greške nema" znači da funkcionalnost nema drugih grešaka.

### Mobilna aplikacija, uloga Korisnik

#### Funkcionalnost: Registracija

**Podaci:** Ime, prezime, telefon, email, korisničko ime, lozinka, potvrda lozinke.

**Opis:** Korisnik koji nema nalog bira registraciju na početku aplikacije, unosi tražene podatke i potvrđuje. Sistem proverava da li su sva polja popunjena, da li telefon ima od 9 do 15 cifara sa opcionim znakom + na početku i da li je email na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs. Deo adrese pre znaka @ ne proverava. Proverava i da korisničko ime ima od 3 do 20 znakova, od slova, cifara i donje crte, i da ni korisničko ime ni email ne koristi drugi nalog. Na kraju proverava da lozinka ima najmanje 8 znakova i da se poklapa sa potvrdom.

U slučaju uspeha, sistem kreira nalog sa ulogom Korisnik, javlja korisniku da je nalog kreiran i otvara prijavu. Korisničko ime posle toga ne može da se promeni.

Za svaku grešku sistem prikazuje poruku koja kaže šta nije u redu. Greške su prazno polje, neispravan email ili telefon, email van fakultetskog domena, zauzeto korisničko ime, email koji već koristi drugi nalog, kratka lozinka i različite lozinke. Sistem tada ne kreira nalog, a uneti podaci ostaju da ih korisnik ispravi.

#### Funkcionalnost: Prijava

**Podaci:** Korisničko ime, lozinka.

**Opis:** Pri pokretanju aplikacije korisnik unosi korisničko ime i lozinku i potvrđuje prijavu. Sistem proverava da su oba polja popunjena, da nalog postoji i da lozinka odgovara. Mobilna aplikacija prima samo nalog sa ulogom Korisnik, ali sistem ulogu proverava tek kad su korisničko ime i lozinka tačni. Provera pre lozinke bi otkrila da nalog postoji.

U slučaju uspeha, sistem otvara katalog opreme i korisniku su dostupne sve funkcionalnosti uloge Korisnik.

Ako je polje prazno, sistem to kaže. Ako su korisničko ime ili lozinka pogrešni, sistem prikazuje istu poruku o pogrešnim podacima, i za nepostojeći nalog i za pogrešnu lozinku, bez navođenja šta je pogrešno. Ako su podaci tačni, a nalog je administratora, sistem ne dozvoljava prijavu i kaže da se taj nalog koristi u veb aplikaciji. Posle svake greške korisnik može ponovo da unese podatke.

#### Funkcionalnost: Odjava

**Podaci:** Nema.

**Opis:** Prijavljeni korisnik bira odjavu. Sistem prekida sesiju i otvara prijavu. Aktivno iznajmljivanje, rezervacije i obaveštenja ostaju sačuvani i korisnik ih vidi posle sledeće prijave. Greške nema.

#### Funkcionalnost: Izmena profila

**Podaci:** Ime, prezime, telefon, email.

**Opis:** Korisnik otvara svoj profil, menja jedno ili više polja i potvrđuje. Sistem prikazuje korisničko ime, ali ne dozvoljava da se menja. Proverava da su ime i prezime popunjeni, da telefon ima od 9 do 15 cifara sa opcionim znakom + na početku, da je email na fakultetskom domenu i da ga ne koristi drugi nalog.

U slučaju uspeha, sistem čuva izmene i potvrđuje da su sačuvane.

Ako je neko polje prazno ili neispravno, ako email nije na fakultetskom domenu ili ga već koristi drugi nalog, sistem prikazuje poruku koja navodi to polje. Ništa ne čuva dok korisnik ne ispravi unos.

#### Funkcionalnost: Promena lozinke

**Podaci:** Trenutna lozinka, nova lozinka, potvrda nove lozinke.

**Opis:** Korisnik u profilu bira promenu lozinke, unosi trenutnu lozinku, novu i potvrdu nove, pa potvrđuje. Sistem proverava da trenutna lozinka odgovara, da nova ima najmanje 8 znakova i da se poklapa sa potvrdom.

U slučaju uspeha, sistem čuva novu lozinku i potvrđuje promenu. Od sledeće prijave važi nova lozinka.

Ako je trenutna lozinka pogrešna, nova prekratka ili se potvrda razlikuje, sistem prikazuje poruku o toj grešci, a lozinka ostaje stara.

#### Funkcionalnost: Katalog opreme

**Podaci:** Pretraga po nazivu, filter po tipu, filter po terminu sa danom, početnim i krajnjim satom.

**Opis:** Posle prijave korisnik vidi katalog. Svaka stavka ima fotografiju i naziv. U katalogu je samo oprema sa statusom Dostupna. Korisnik može da unese deo naziva za pretragu, da izabere tip sa liste i da zada termin. Tipovi su kamera, mikrofon, laptop, projektor, stativ i ostalo. Kad je termin zadat, katalog prikazuje samo opremu koja je slobodna u celom tom terminu, pa korisnik ne mora da otvara kalendar svakog primerka redom. Pretraga i filteri mogu da se kombinuju. Kad korisnik izabere stavku, sistem otvara detalje opreme, a ako je termin zadat, odmah priprema rezervaciju tog termina.

Za zadati termin važe ista pravila kao pri rezervaciji. Dan mora biti radni, sati celi i između 08:00 i 20:00, a početak najviše 30 dana unapred. Ako termin ne poštuje ta pravila, sistem kaže šta nije u redu. Ako nijedna oprema ne odgovara pretrazi i filterima, sistem to kaže i korisnik može da promeni uslove.

#### Funkcionalnost: Detalji opreme i kalendar

**Podaci:** Izabrani dan.

**Opis:** Kad korisnik izabere opremu u katalogu, sistem prikazuje tip, opis i cenu po satu. Korisnik bira dan, od danas do 30 dana unapred. Za radni dan sistem prikazuje svih 12 satnih termina između 08:00 i 20:00, svaki kao slobodan ili zauzet. Za subotu i nedelju sistem kaže da je neradni dan i ne nudi termine. Zauzeti termin ne otkriva ko ga je rezervisao. Ako je oprema trenutno u prekoračenju kod drugog korisnika, sistem to kaže, takođe bez imena. Termini koji su u današnjem danu već počeli nisu slobodni za rezervaciju. Iz detalja korisnik prelazi na rezervaciju.

Greške nema. Radni dan bez ijedne rezervacije prikazuje sve termine kao slobodne.

#### Funkcionalnost: Rezervacija

**Podaci:** Dan, početni sat, krajnji sat.

**Opis:** Iz detalja opreme korisnik bira dan, početni i krajnji sat i potvrđuje rezervaciju. Sistem proverava da je dan radni, od ponedeljka do petka, da je termin u celim satima, unutar jednog dana, između 08:00 i 20:00 i da traje najmanje 1 sat. Proverava i da početak nije u prošlosti ni dalje od 30 dana, da se termin ne preklapa ni sa jednom drugom rezervacijom ili iznajmljivanjem te opreme i da oprema još ima status Dostupna. Proverava i da korisnik nema već 5 predstojećih rezervacija, da ne kasni sa vraćanjem neke opreme i da nema iznajmljivanje neplaćeno duže od 7 dana. Server proverava preklapanje u trenutku potvrde, pa kad dva korisnika istovremeno potvrde isti termin, rezervaciju dobija samo prvi. Isti korisnik može da rezerviše različitu opremu u istom terminu. Ako je oprema u tom trenutku u prekoračenju kod drugog korisnika, sistem to kaže pre potvrde. Posle potvrde na rezervaciju se primenjuju ista upozorenja kao na ostale rezervacije te opreme.

U slučaju uspeha, sistem zauzima termin, pamti cenu po satu iz tog trenutka i prikazuje procenu cene, a to je cena po satu puta broj sati. Rezervacija ulazi u listu korisnikovih rezervacija u stanju Rezervisano.

Ako je dan neradni, termin u prošlosti, zauzet ili van dozvoljenog raspona, sistem odbija rezervaciju i kaže razlog. Ako je administrator u međuvremenu povukao opremu, sistem to kaže i ne pravi rezervaciju. Ako korisnik već ima 5 predstojećih rezervacija, sistem kaže da prvo mora neku da iskoristi ili otkaže. Ako korisnik kasni sa vraćanjem, sistem kaže da nova rezervacija nije moguća dok ne vrati opremu. Ako ima iznajmljivanje neplaćeno duže od 7 dana, sistem kaže da nova rezervacija nije moguća dok ga ne plati. Korisnik zatim bira drugi termin ili drugu opremu.

#### Funkcionalnost: Moje rezervacije, otkazivanje i zamena primerka

**Podaci:** Izabrana rezervacija, izabrani zamenski primerak.

**Opis:** Korisnik otvara listu svojih predstojećih rezervacija, to jest onih u stanju Rezervisano. Za svaku vidi opremu, dan i sate. Ako prethodnik kasni sa vraćanjem te opreme, uz rezervaciju stoji upozorenje da oprema kasni. Kad korisnik izabere rezervaciju, sistem mu nudi otkazivanje i traži potvrdu. Posle potvrde sistem prebacuje rezervaciju u stanje Otkazano i oslobađa termin, pa ga drugi korisnici mogu rezervisati.

Dok oprema kasni, sistem nudi i zamenu primerka. Prikazuje slobodne primerke istog tipa za isti termin, a uz svaki naziv, fotografiju, cenu po satu i novu procenu za isti broj sati. Tako korisnik pre potvrde vidi koliko mu zamena menja iznos. Kad korisnik izabere primerak i potvrdi, sistem u istom koraku oslobađa stari termin i zauzima novi, sa cenom po satu novog primerka iz tog trenutka. Rezervacija ostaje u stanju Rezervisano.

Ako nema slobodnog primerka istog tipa, sistem to kaže, a korisnik može da sačeka ili da otkaže. Ako je izabrani primerak u međuvremenu zauzeo neko drugi, sistem to kaže i nudi ostale. Ako korisnik odustane, rezervacija ostaje kakva je bila. Preuzete i istekle rezervacije više ne mogu da se otkažu i nisu u ovoj listi. Otkazane i istekle rezervacije korisnik nalazi u istoriji.

#### Funkcionalnost: Potvrda preuzimanja

**Podaci:** Izabrana rezervacija, QR kod sa uređaja.

**Opis:** Kad dođe vreme za preuzimanje, korisnik na mestu za preuzimanje i vraćanje bira rezervaciju u svojoj listi i kamerom skenira QR nalepnicu sa uređaja. Sistem po vremenu servera proverava da je trenutno vreme najranije 1 sat pre rezervisanog početka, ali ne pre 08:00, i najkasnije rezervisani kraj. Proverava i da je oprema u tom trenutku slobodna. To znači da nema aktivnog iznajmljivanja te opreme i da nema druge rezervacije te opreme koja je u toku, čak i ako je njen korisnik još nije preuzeo. Na kraju proverava da skenirani kod pripada baš opremi iz rezervacije.

U slučaju uspeha, sistem beleži vreme servera kao stvarni početak, prebacuje stanje u Aktivno i od tog trenutka računa iznos. Korisnik dobija obaveštenje o početku iznajmljivanja. Korisnika koji kasni sa vraćanjem druge opreme ili ima neplaćeno iznajmljivanje sistem ne blokira, jer mu je ova rezervacija već dodeljena. Ako preuzme ranije, na primer u 9:40 za termin od 10:00, obračun teče od 9:40.

Ako uređaj nije na mestu ili je oštećen, korisnik pre potvrde prijavljuje problem, kako opisuje funkcionalnost Prijava problema. Ako je kod sa drugog uređaja ili ga sistem ne prepoznaje, sistem to kaže i ne beleži preuzimanje. Ako je prerano, sistem kaže od kog sata preuzimanje postaje moguće. Ako opremu zauzima tuđa rezervacija ili iznajmljivanje čiji termin još traje, sistem kaže do kog sata je oprema zauzeta. Preuzimanje tada postaje moguće kad se oprema oslobodi. Ako prethodnik kasni, sistem kaže da oprema kasni sa vraćanjem i nudi zamenu primerka. Ako aplikacija nema dozvolu za kameru ili nema veze sa serverom, sistem to kaže. U svim ovim slučajevima rezervacija ostaje Rezervisano.

Ako rezervisani kraj prođe bez preuzimanja, a oprema je bila slobodna tokom celog termina, rezervacija prelazi u Isteklo, bez naplate, i korisnik dobija obaveštenje o isteku. Ako zbog kašnjenja prethodnika oprema nije bila slobodna u nekom delu termina, rezervacija prelazi u Otkazano, sa razlogom oprema nije vraćena, i korisnik dobija obaveštenje o tome.

#### Funkcionalnost: Aktivno iznajmljivanje i produženje

**Podaci:** Novi kraj, pri produženju.

**Opis:** Korisnik otvara aktivno iznajmljivanje i vidi opremu, stvarni početak, trajanje koje se stalno osvežava, trenutni iznos i rezervisani kraj. Kad rezervisani kraj prođe, vidi i oznaku prekoračenja. Sistem trenutni iznos računa po istoj formuli kao konačni, pa je to uvek iznos koji bi korisnik platio da opremu vrati u tom trenutku. Ako korisnik ima više aktivnih iznajmljivanja, bira jedno sa liste. Odavde prelazi na vraćanje opreme i na prijavu problema.

Pre rezervisanog kraja korisnik može da produži iznajmljivanje. Bira novi kraj u celim satima, a sistem proverava da su svi sati do novog kraja slobodni za tu opremu, da novi kraj nije posle 20:00 i da oprema još ima status Dostupna. U slučaju uspeha, sistem pomera rezervisani kraj, a cena po satu ostaje ista. Produženje nudi i podsetnik sat pre kraja.

Ako je neki od sledećih sati zauzet, sistem kaže do kog sata je produženje moguće. Ako je novi kraj posle 20:00, sistem ga ne prihvata. Kad je iznajmljivanje već u prekoračenju, produženje nije moguće. Ako korisnik kasni sa vraćanjem druge opreme, sistem kaže da produženje nije moguće dok je ne vrati. Ako je administrator u međuvremenu poslao opremu na održavanje ili je isključio, sistem kaže da produženje nije moguće. Prekoračenje ne prekida iznajmljivanje. Ono ostaje aktivno i obračun teče dok korisnik ne vrati opremu.

#### Funkcionalnost: Vraćanje opreme

**Podaci:** QR kod mesta za preuzimanje i vraćanje, 1 do 3 fotografije snimljene kamerom.

**Opis:** Korisnik donosi opremu na mesto za preuzimanje i vraćanje na fakultetu. Iz aktivnog iznajmljivanja bira vraćanje i prvo kamerom skenira QR kod mesta. Zatim snima od 1 do 3 fotografije opreme ostavljene na tom mestu i potvrđuje vraćanje. Izbor fotografije iz galerije nije moguć, jer fotografija treba da pokaže stanje opreme u trenutku vraćanja.

U slučaju uspeha, sistem beleži vreme servera kao stvarni kraj i računa konačan iznos. Iznos je cena po satu zapamćena pri rezervaciji, odnosno pri zameni primerka, puta broj započetih minuta, podeljeno sa 60, zaokruženo na najbliži ceo dinar. Za 300 din po satu i 190 minuta iznos je 950 din. Stanje postaje Završeno, a sistem čuva fotografije kao evidenciju o stanju opreme. Korisnik vidi konačan iznos i dobija obaveštenje o završetku, a sistem mu odmah nudi plaćanje. Iznajmljivanje je Neplaćeno dok korisnik ne plati. Ako je vratio opremu pre rezervisanog kraja, sistem oslobađa ostatak termina. Ako ju je vratio kasnije, plaća stvarno vreme, a korisnici čiju je rezervaciju kašnjenje ugrozilo dobijaju obaveštenje da je oprema vraćena.

Van radnog dana između 08:00 i 20:00 sistem kaže da mesto za preuzimanje i vraćanje tada nije dostupno i od kada je vraćanje moguće. Ako skenirani kod nije kod mesta za preuzimanje i vraćanje, sistem kaže da se oprema vraća na tom mestu i ne nastavlja. Ako korisnik nije snimio nijednu fotografiju, sistem ne završava iznajmljivanje i kaže da je fotografija obavezna. Posle treće fotografije sistem više ne nudi snimanje. Ako aplikacija nema dozvolu za kameru, sistem kaže da je dozvola potrebna za vraćanje. Ako nema veze sa serverom, sistem kaže da vraćanje nije zabeleženo. U svim ovim slučajevima iznajmljivanje ostaje Aktivno, a obračun teče dalje.

#### Funkcionalnost: Plaćanje

**Podaci:** Izabrano iznajmljivanje, način plaćanja. Za plaćanje karticom korisnik podatke kartice unosi na Stripe stranici, a ne u aplikaciji.

**Opis:** Korisnik plaća završeno ili zatvoreno iznajmljivanje sa statusom Neplaćeno. Plaćanje mu se nudi odmah posle vraćanja opreme, a kasnije iz detalja u istoriji i iz podsetnika o neplaćenom iznosu. Sistem prikazuje opremu, trajanje i iznos i nudi dva načina, karticom i po predračunu.

Kad korisnik izabere karticu, aplikacija otvara Stripe stranicu za plaćanje sa tim iznosom. Korisnik unosi podatke kartice i potvrđuje. Kad Stripe javi serveru da je plaćanje uspelo, sistem menja status u Plaćeno i beleži način i vreme plaćanja. Korisnik vidi potvrdu i dobija obaveštenje o uplati.

Kad korisnik izabere predračun, sistem pravi PDF predračun sa podacima za uplatnicu i NBS IPS QR kodom, kako opisuje pretpostavka 25. Korisnik može da ga sačuva, odštampa ili da QR kod skenira u aplikaciji svoje banke. Status ostaje Neplaćeno dok administrator ne evidentira uplatu. Predračun za isto iznajmljivanje uvek ima isti iznos i poziv na broj, pa korisnik može da ga preuzme ponovo.

Ako Stripe odbije karticu ili korisnik odustane na Stripe stranici, sistem kaže da plaćanje nije uspelo, a status ostaje Neplaćeno. Korisnik tada može ponovo da pokuša ili da izabere predračun. U test režimu Stripe prihvata samo test kartice, pa odbija i pravu karticu. Ako je iznajmljivanje u međuvremenu plaćeno, na primer jer je administrator evidentirao uplatu, sistem to kaže i ne otvara plaćanje. Ako nema veze sa serverom ili Stripe stranica ne može da se otvori, sistem kaže da plaćanje trenutno nije moguće.

#### Funkcionalnost: Istorija iznajmljivanja

**Podaci:** Nema.

**Opis:** Korisnik otvara istoriju i vidi sve svoje stavke koje više nisu u toku, svaku sa stanjem. Za Završeno i Zatvoreno vidi datum, trajanje, ukupnu cenu i status plaćanja. Za Otkazano i Isteklo vidi datum i rezervisani termin, bez trajanja i iznosa, jer korišćenja nije bilo. Kad izabere završeno iznajmljivanje, sistem otvara detalj sa fotografijama koje je korisnik snimio pri vraćanju, a iz detalja može da prijavi problem sa tom opremom. Za zatvoreno iznajmljivanje detalj prikazuje napomenu administratora. Ako je završeno ili zatvoreno iznajmljivanje Neplaćeno, iz detalja prelazi na plaćanje.

Ako korisnik još nema nijednu stavku u istoriji, sistem kaže da je istorija prazna.

#### Funkcionalnost: Obaveštenja

**Podaci:** Nema.

**Opis:** Svako obaveštenje stiže kao push obaveštenje na telefon i ostaje u listi obaveštenja u aplikaciji. Korisnik dobija obaveštenja:

- o početku i o završetku iznajmljivanja;
- da je preuzimanje moguće, sat pre rezervisanog početka, ali ne pre 08:00. Ako je oprema tada zauzeta tuđom rezervacijom koja je u toku, ovo obaveštenje stiže tek kad se oprema oslobodi;
- sat pre rezervisanog kraja, kao podsetnik, uz ponudu produženja kad je produženje moguće;
- u trenutku rezervisanog kraja ako oprema nije vraćena, i zatim na svakih 30 minuta kašnjenja, sa trajanjem kašnjenja i trenutnim iznosom, dok korisnik ne vrati opremu ili administrator ne zatvori iznajmljivanje. Ovi podsetnici stižu samo u radno vreme, jer van njega opremu nije moguće vratiti;
- kad prethodnik kasni sa opremom koju korisnik ima rezervisanu. Za rezervaciju danas ili sutra upozorenje stiže odmah, a za kasniju kad počne vreme za preuzimanje, umesto obaveštenja da je preuzimanje moguće. Korisnik dobija obaveštenje i kad prethodnik vrati opremu;
- o uspešnoj uplati, karticom ili kad administrator evidentira uplatu po predračunu, i podsetnik petog dana posle završetka ako iznajmljivanje još nije plaćeno;
- o isteku rezervacije, o otkazivanju zbog povlačenja opreme ili zbog nevraćene opreme i o tome da je administrator zatvorio iznajmljivanje.

Svako obaveštenje ima tekst i vreme, a nepročitana su označena. Kad korisnik otvori obaveštenje, sistem ga označava kao pročitano. Obaveštenja ostaju u listi i posle čitanja.

Greške nema. Ako korisnik nije dozvolio push obaveštenja, ona stižu samo u listu u aplikaciji. Ako obaveštenja još nema, lista je prazna.

#### Funkcionalnost: Prijava problema

**Podaci:** Opis, fotografija.

**Opis:** Korisnik prijavljuje problem iz svog aktivnog ili završenog iznajmljivanja. Može i iz rezervacije pre nego što potvrdi preuzimanje, u vremenskom prozoru za preuzimanje, od sat pre početka, ali ne pre 08:00, do rezervisanog kraja. Taj drugi slučaj je za opremu koja nije na mestu ili je zatečena oštećena. Korisnik bira iznajmljivanje ili rezervaciju, unosi opis, dodaje jednu fotografiju i potvrđuje. Uz rezervaciju fotografiju snima kamerom, jer ona dokazuje stanje opreme u tom trenutku. Uz iznajmljivanje može da je snimi ili izabere iz galerije. Sistem proverava da opis ima od 10 do 300 znakova i da je fotografija priložena, a za fotografiju iz galerije i da je JPG ili PNG i da ima najviše 5 MB.

U slučaju uspeha, sistem čuva prijavu u stanju Nova, povezuje je sa tim iznajmljivanjem ili rezervacijom, beleži vreme i potvrđuje da je prijava poslata. Prijavu iz rezervacije sistem vezuje i za poslednje prethodno iznajmljivanje te opreme, pa administrator vidi ko je opremu poslednji imao i fotografije sa njegovog vraćanja. Posle prijave oštećenja korisnik može da preuzme opremu, a prijava dokazuje da oštećenje nije njegovo. Ako oprema nije na mestu, korisnik može da otkaže rezervaciju bez posledica. Prijava ne menja status opreme. O daljim koracima odlučuje administrator, a korisnik status prijave ne prati.

Ako je opis kraći od 10 znakova ili duži od 300, ako nema fotografije ili je fotografija pogrešnog formata ili veća od 5 MB, sistem prikazuje poruku i ne čuva prijavu dok korisnik ne ispravi unos. Ako fotografija mora da se snimi, a aplikacija nema dozvolu za kameru, sistem kaže da je dozvola potrebna.

### Veb aplikacija, uloga Administrator

#### Funkcionalnost: Prijava

**Podaci:** Korisničko ime, lozinka.

**Opis:** Administrator unosi korisničko ime i lozinku i potvrđuje prijavu. Sistem proverava da su oba polja popunjena, da nalog postoji i da lozinka odgovara. Veb aplikacija prima samo nalog sa ulogom Administrator, ali sistem ulogu proverava tek kad su korisničko ime i lozinka tačni, jer bi provera pre lozinke otkrila da nalog postoji. Administratorski nalog postoji unapred, a registracije nema.

U slučaju uspeha, sistem otvara pregled opreme i prikazuje broj novih prijava problema, broj iznajmljivanja u prekoračenju i broj opreme kojoj je kontrola dospela.

Ako je polje prazno, sistem to kaže. Ako su korisničko ime ili lozinka pogrešni, sistem prikazuje istu poruku o pogrešnim podacima, bez navođenja šta je pogrešno. Ako su podaci tačni, a nalog je korisnika, sistem ne dozvoljava prijavu i kaže da se taj nalog koristi u mobilnoj aplikaciji. Posle svake greške administrator može ponovo da unese podatke.

#### Funkcionalnost: Odjava

**Podaci:** Nema.

**Opis:** Administrator bira odjavu. Sistem prekida sesiju i otvara prijavu. Greške nema.

#### Funkcionalnost: Izmena profila

**Podaci:** Ime, prezime, telefon, email.

**Opis:** Administrator otvara svoj profil, menja jedno ili više polja i potvrđuje. Sistem prikazuje korisničko ime, ali ne dozvoljava da se menja. Proverava da su ime i prezime popunjeni, da telefon ima od 9 do 15 cifara sa opcionim znakom + na početku, da email ima deo pre znaka @ i domen posle njega i da ga ne koristi drugi nalog.

U slučaju uspeha, sistem čuva izmene i potvrđuje da su sačuvane.

Ako je neko polje prazno ili neispravno, ili email već koristi drugi nalog, sistem prikazuje poruku koja navodi to polje. Ništa ne čuva dok administrator ne ispravi unos.

#### Funkcionalnost: Promena lozinke

**Podaci:** Trenutna lozinka, nova lozinka, potvrda nove lozinke.

**Opis:** Administrator u profilu bira promenu lozinke, unosi trenutnu lozinku, novu i potvrdu nove, pa potvrđuje. Sistem proverava da trenutna lozinka odgovara, da nova ima najmanje 8 znakova i da se poklapa sa potvrdom.

U slučaju uspeha, sistem čuva novu lozinku i potvrđuje promenu.

Ako je trenutna lozinka pogrešna, nova prekratka ili se potvrda razlikuje, sistem prikazuje poruku o toj grešci, a lozinka ostaje stara.

#### Funkcionalnost: Pregled opreme

**Podaci:** Pretraga po nazivu, filter po tipu i statusu.

**Opis:** Posle prijave administrator vidi spisak sve opreme, bez obzira na status, sa nazivom, tipom i statusom. Uz opremu kojoj je kontrola dospela stoji oznaka. Može da unese deo naziva za pretragu i da filtrira po tipu i po statusu Dostupna, Na održavanju ili Isključena. Iz spiska otvara dodavanje nove opreme, detalj opreme sa istorijom statusa, izmenu postojeće opreme, promenu statusa i spisak opreme za kontrolu.

Ako nijedna oprema ne odgovara pretrazi i filterima, sistem to kaže.

#### Funkcionalnost: Detalj opreme i istorija statusa

**Podaci:** Izabrana oprema.

**Opis:** Administrator iz pregleda opreme otvara jednu stavku. Sistem prikazuje njene podatke i trenutni status, istoriju svih promena statusa, istoriju kontrola i sve prijave problema za tu opremu. Uz svaku promenu statusa stoje vreme, stari i novi status, razlog i administrator. Uz svaku kontrolu stoje vreme, ishod, napomena i administrator, a iznad njih period kontrole i rok sledeće. Tako administrator vidi koliko je puta i zašto oprema bila na održavanju. Iz detalja prelazi na izmenu opreme, na promenu statusa i na kontrolu, a može i ponovo da odštampa QR kod uređaja.

Greške nema. Istorija statusa nikad nije prazna, jer sistem prvu stavku upisuje pri dodavanju opreme. Istorija kontrola je prazna dok administrator ne evidentira prvu kontrolu.

#### Funkcionalnost: Dodavanje opreme

**Podaci:** Naziv, tip, opis, cena po satu, period kontrole u danima, fotografija.

**Opis:** Administrator bira dodavanje opreme, unosi naziv, bira tip sa liste, unosi opis, cenu po satu u dinarima i period kontrole u danima, dodaje fotografiju i potvrđuje. Sistem proverava da su sva polja popunjena, da je cena ceo broj veći od 0, da je period kontrole ceo broj od 7 do 365 i da je fotografija JPG ili PNG, najviše 5 MB.

U slučaju uspeha, oprema ulazi u sistem sa statusom Dostupna i odmah se pojavljuje u katalogu i u pregledu opreme. Sistem upisuje prvu stavku u istoriju statusa, sa razlogom dodavanje opreme, i generiše QR kod te opreme. Administrator taj kod štampa i lepi na uređaj. Rok prve kontrole sistem računa od dana dodavanja.

Ako je neko polje prazno, cena ili period kontrole neispravni, format fotografije pogrešan ili je fotografija veća od 5 MB, sistem prikazuje poruku koja navodi to polje. Opremu ne dodaje dok administrator ne ispravi unos.

#### Funkcionalnost: Izmena opreme

**Podaci:** Naziv, tip, opis, cena po satu, period kontrole u danima, fotografija.

**Opis:** Administrator iz pregleda opreme bira stavku i menja bilo koji od ovih podataka. Sistem unapred popunjava postojeće vrednosti, a fotografija ostaje ista ako administrator ne izabere novu. Posle potvrde sistem proverava ista pravila kao pri dodavanju, to jest popunjena polja, cenu kao ceo broj veći od 0, period kontrole od 7 do 365 dana i fotografiju JPG ili PNG do 5 MB. Status se ovde ne menja, za to postoji promena statusa.

U slučaju uspeha, sistem čuva izmene. Nova cena važi samo za nove rezervacije, a postojeće rezervacije zadržavaju cenu iz trenutka rezervacije. Novi period kontrole važi od poslednje kontrole, a ako kontrole još nije bilo, od dana dodavanja opreme.

Greške su iste kao pri dodavanju. Sistem prikazuje poruku i ne čuva izmene dok administrator ne ispravi unos.

#### Funkcionalnost: Promena statusa opreme

**Podaci:** Novi status, razlog promene.

**Opis:** Administrator iz pregleda ili detalja opreme bira stavku i novi status, Dostupna, Na održavanju ili Isključena, i upisuje razlog promene, na primer "servis objektiva" ili "vraćeno sa servisa". Opremu nije moguće obrisati, a trajno povlačenje je status Isključena. Kad menja status iz Dostupna u Na održavanju ili Isključena, sistem pre potvrde prikazuje koliko rezervacija te opreme u stanju Rezervisano će otkazati. Administrator potvrđuje ili odustaje.

U slučaju potvrde, sistem menja status i u istoriju statusa te opreme upisuje vreme, stari i novi status, razlog i administratora. Sve rezervacije te opreme u stanju Rezervisano, i one čiji je termin već počeo, prelaze u stanje Otkazano, a svaki pogođeni korisnik dobija obaveštenje. Aktivno iznajmljivanje te opreme se završava normalno, ali korisnik više ne može da ga produži. Oprema odmah nestaje iz kataloga, jer korisnik vidi samo opremu sa statusom Dostupna. Kad se status menja u Dostupna ili između Na održavanju i Isključena, nema rezervacija za otkazivanje, pa sistem samo menja status i upisuje promenu u istoriju. Kad se status menja iz Na održavanju ili Isključena u Dostupna, sistem upisuje i kontrolu sa ishodom ispravna, pa rok sledeće kontrole računa od tog dana.

Ako razlog nije unet ili ima manje od 5 ili više od 200 znakova, sistem prikazuje poruku i ne menja status. Ako administrator odustane, ništa se ne menja.

#### Funkcionalnost: Redovna kontrola opreme

**Podaci:** Izabrana oprema, ishod kontrole, napomena.

**Opis:** Administrator otvara spisak opreme za kontrolu. Na vrhu je oprema kojoj je kontrola dospela, poređana po tome koliko dugo kontrola kasni, a ispod nje oprema kojoj kontrola dospeva u narednih 7 dana. Uz svaku opremu stoje datum poslednje kontrole, rok sledeće i oznaka ako je oprema trenutno kod korisnika. Administrator izabere opremu, pregleda je na mestu za preuzimanje i vraćanje i bira ishod, ispravna, na održavanje ili isključiti, uz napomenu. Sistem proverava da oprema ima status Dostupna, da nije kod korisnika i da napomena poštuje ograničenje 12.

U slučaju uspeha, sistem upisuje kontrolu u istoriju kontrola te opreme, sa vremenom, ishodom, napomenom i administratorom. Ako je oprema ispravna, sistem novi rok računa od tog dana i oprema nestaje sa spiska. Ako administrator izabere na održavanje ili isključiti, sistem pre potvrde prikazuje koliko rezervacija te opreme će otkazati, a posle potvrde menja status kao u promeni statusa opreme, sa napomenom kontrole kao razlogom. Ako oprema nije na mestu, administrator bira isključiti i to upisuje u napomenu.

Ako je oprema kod korisnika, sistem kaže do kada je zauzeta i ne nudi kontrolu. Ako napomena nedostaje kad oprema ide na održavanje ili se isključuje, ili je duža od 200 znakova, sistem prikazuje poruku i ne beleži kontrolu. Ako administrator odustane, ništa se ne menja. Ako nijedna oprema nije na spisku, sistem kaže da trenutno nema opreme za kontrolu.

#### Funkcionalnost: Pregled iznajmljivanja

**Podaci:** Filter po stanju, statusu plaćanja, opremi i korisniku, pretraga po pozivu na broj.

**Opis:** Administrator otvara pregled svih iznajmljivanja i za svako vidi korisnika, opremu, početak, kraj, iznos, stanje, status plaćanja i oznaku prekoračenja. Može da filtrira po stanju, statusu plaćanja, opremi i korisniku i da traži iznajmljivanje po pozivu na broj. Za aktivno iznajmljivanje iznos je trenutni, za završeno i zatvoreno konačan, a za rezervaciju koja još nije preuzeta sistem prikazuje rezervisani termin bez iznosa. Oznaka prekoračenja stoji uz iznajmljivanje koje traje ili je završeno posle rezervisanog kraja. Tako administrator vidi i kad prethodnik nije vratio opremu i zbog toga je sledeća rezervacija ugrožena. Uz svako iznajmljivanje u prekoračenju sistem prikazuje koliko kasnijih rezervacija te opreme ono ugrožava. Iz toga administrator zna koga da pozove van sistema i da li treba da zatvori iznajmljivanje. Kad izabere stavku, sistem otvara detalj iznajmljivanja.

Ako nijedno iznajmljivanje ne odgovara filterima, sistem to kaže.

#### Funkcionalnost: Detalj iznajmljivanja

**Podaci:** Izabrano iznajmljivanje.

**Opis:** Administrator otvara jedno iznajmljivanje iz pregleda iznajmljivanja ili iz prijave problema. Sistem prikazuje podatke korisnika, rezervisano i stvarno vreme početka i kraja, konačan obračun, fotografije koje je korisnik priložio pri vraćanju i prijave problema vezane za to iznajmljivanje. Iz prijave administrator otvara njen detalj. Za iznajmljivanje koje još traje obračun je trenutni, a fotografija nema dok korisnik ne vrati opremu. Za iznajmljivanje koje je zatvorio administrator sistem prikazuje i njegovu napomenu. Za završeno i zatvoreno iznajmljivanje prikazuje status plaćanja i poziv na broj, a za plaćeno i način i datum uplate. Za neplaćeno iznajmljivanje administrator odavde pokreće evidenciju uplate. Za aktivno iznajmljivanje koje je prekoračilo rezervisani kraj administrator odavde pokreće zatvaranje iznajmljivanja.

Greške nema.

#### Funkcionalnost: Kalendar rezervacija

**Podaci:** Dan ili nedelja, filter po opremi.

**Opis:** Administrator bira prikaz za jedan dan ili celu nedelju i po želji filtrira po opremi. Sistem prikazuje sve rezervacije i iznajmljivanja po satima, od 08:00 do 20:00, sa opremom, korisnikom i stanjem. Otkazane i istekle rezervacije ne prikazuje, jer ne zauzimaju termin. Završeno i zatvoreno iznajmljivanje zauzimaju vreme do stvarnog kraja, a aktivno iznajmljivanje koje je prekoračilo kraj zauzima vreme do trenutnog sata. Subota i nedelja nemaju termine. U kalendaru administrator samo gleda zauzetost i ništa ne menja.

Greške nema. Ako u izabranom periodu nema nijedne rezervacije, sistem to kaže.

#### Funkcionalnost: Prijave problema

**Podaci:** Izabrana prijava, odluka.

**Opis:** Administrator vidi broj novih prijava čim se prijavi na sistem i svaki put kad otvori pregled opreme ili listu prijava, pa novu prijavu primeti bez traženja. U listi su nove prijave prve, a obrađene dolaze posle njih. Kad izabere prijavu, vidi opis, fotografiju, vreme, korisnika i povezano iznajmljivanje, a iz njega otvara fotografije sa vraćanja. Za novu prijavu bira jednu od tri odluke, bez mera, na održavanje ili isključiti. Sama prijava ne menja status opreme, to radi tek ova odluka.

Ako izabere bez mera, prijava postaje Obrađena, a status opreme ostaje isti. Ako izabere na održavanje ili isključiti, sistem pre potvrde prikazuje koliko rezervacija te opreme u stanju Rezervisano će otkazati. Posle potvrde oprema dobija status Na održavanju, odnosno Isključena, a sistem upisuje promenu u istoriju statusa, sa prijavom kao razlogom. Rezervacije prelaze u Otkazano, pogođeni korisnici dobijaju obaveštenje, a prijava postaje Obrađena. Aktivno iznajmljivanje se završava normalno, ali korisnik više ne može da ga produži. Ako oprema već nema status Dostupna, nema šta da se otkaže, pa sistem samo postavlja izabrani status.

Greške nema. Ako administrator odustane pre potvrde, prijava ostaje Nova. Obrađenu prijavu više nije moguće menjati.

#### Funkcionalnost: Zatvaranje iznajmljivanja

**Podaci:** Izabrano iznajmljivanje, napomena, status opreme posle zatvaranja.

**Opis:** Ova funkcionalnost je za slučaj kad korisnik ne vrati opremu, na primer jer je izgubljena ili ukradena. Administrator otvara detalj aktivnog iznajmljivanja koje je prekoračilo rezervisani kraj i bira zatvaranje. Upisuje napomenu o razlogu i bira status opreme posle zatvaranja. Bira Dostupna ako je oprema ipak stigla na fakultet, a Na održavanju ili Isključena ako nije. Ako izabrani status povlači otkazivanje, sistem pre potvrde prikazuje koliko rezervacija te opreme će otkazati. Sistem proverava da je iznajmljivanje Aktivno, da je rezervisani kraj prošao i da napomena ima od 5 do 200 znakova.

U slučaju uspeha, sistem beleži vreme servera kao stvarni kraj, računa konačan iznos po istoj formuli kao pri vraćanju i prebacuje stanje u Zatvoreno, bez fotografija. Iznajmljivanje dobija status plaćanja Neplaćeno, kao i završeno. Korisnik dobija obaveštenje da je administrator zatvorio iznajmljivanje, sa napomenom. Ako se izabrani status razlikuje od trenutnog, sistem ga menja kao u promeni statusa opreme, sa napomenom kao razlogom. Upisuje promenu u istoriju statusa. Pri prelazu iz Dostupna u Na održavanju ili Isključena otkazuje i sve rezervacije te opreme u stanju Rezervisano i obaveštava korisnike. Tako sledeći korisnici ne dobijaju obaveštenje da je preuzimanje moguće za opremu koje nema.

Ako iznajmljivanje nije prekoračilo kraj, sistem ne nudi zatvaranje. Ako napomena nije uneta ili je van dozvoljene dužine, sistem prikazuje poruku i ne zatvara iznajmljivanje. Ako administrator odustane, iznajmljivanje ostaje Aktivno.

#### Funkcionalnost: Evidencija uplate

**Podaci:** Poziv na broj ili izabrano iznajmljivanje, datum uplate.

**Opis:** Administrator evidentira uplatu po predračunu kad je vidi na izvodu računa fakulteta. Iznajmljivanje nalazi po pozivu na broj iz uplate ili ga otvara iz pregleda iznajmljivanja filtriranog na Neplaćeno. Sistem prikazuje korisnika, opremu, iznos i poziv na broj. Administrator proverava da uplaćeni iznos odgovara, unosi datum uplate i potvrđuje. Sistem proverava da je iznajmljivanje Neplaćeno i da datum nije u budućnosti ni pre završetka iznajmljivanja.

U slučaju uspeha, sistem menja status u Plaćeno i beleži način plaćanja predračunom, datum uplate i administratora. Korisnik dobija obaveštenje o uplati. Ako je to bio jedini dug korisnika stariji od 7 dana, korisnik ponovo može da pravi rezervacije.

Ako poziv na broj ne pripada nijednom iznajmljivanju, sistem to kaže. Ako je iznajmljivanje već plaćeno, sistem kaže kada i na koji način i ništa ne menja. Ako datum nije ispravan, sistem prikazuje poruku i ne evidentira uplatu. Ako uplaćeni iznos ne odgovara, administrator ne evidentira uplatu i rešava to sa korisnikom van sistema, jer su delimične uplate van opsega. Ako administrator odustane, ništa se ne menja.
