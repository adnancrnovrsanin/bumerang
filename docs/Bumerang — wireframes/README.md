# Bumerang — prototip (HeroUI) — entire project

This project’s pages, files, and uploads as this browser tab had them at export.
Anything left out is listed below.

## Contents

### Pregled

- `Main.dc.html` — Bumerang — pregled prototipa

### Mobilna aplikacija

- `m-prijava.dc.html` — Prijava
- `m-registracija.dc.html` — Registracija
- `m-katalog.dc.html` — Katalog opreme
- `m-katalog-filter.dc.html` — Katalog: filter po terminu
- `m-detalji.dc.html` — Detalji opreme i kalendar
- `m-rezervacija.dc.html` — Rezervacija
- `m-rezervacija-ok.dc.html` — Rezervacija potvrđena
- `m-rezervacije.dc.html` — Moje rezervacije
- `m-rezervacija-detalj.dc.html` — Detalj rezervacije
- `m-otkazivanje.dc.html` — Otkazivanje rezervacije
- `m-zamena.dc.html` — Zamena primerka
- `m-preuzimanje.dc.html` — Potvrda preuzimanja (QR)
- `m-aktivno.dc.html` — Aktivno iznajmljivanje
- `m-produzenje.dc.html` — Produženje
- `m-vracanje-qr.dc.html` — Vraćanje 1/3: QR mesta
- `m-vracanje-foto.dc.html` — Vraćanje 2/3: fotografije
- `m-vracanje-ok.dc.html` — Vraćanje 3/3: obračun
- `m-prijava-problema.dc.html` — Prijava problema
- `m-istorija.dc.html` — Istorija iznajmljivanja
- `m-istorija-detalj.dc.html` — Detalj iz istorije
- `m-obavestenja.dc.html` — Obaveštenja
- `m-profil.dc.html` — Profil
- `m-lozinka.dc.html` — Promena lozinke
- `m-greska-prijava.dc.html` — Greška: prijava
- `m-greska-rezervacija.dc.html` — Greška: rezervacija
- `m-greska-preuzimanje.dc.html` — Greška: preuzimanje
- `m-prekoracenje.dc.html` — Stanje: prekoračenje
- `m-greska-vracanje.dc.html` — Greška: vraćanje
- `m-placanje.dc.html` — Izbor načina plaćanja
- `m-stripe.dc.html` — Kartica: Stripe korak
- `m-placanje-ok.dc.html` — Plaćeno
- `m-predracun.dc.html` — Predračun (NBS IPS QR)
- `m-greska-placanje.dc.html` — Greška: plaćanje

### Veb aplikacija

- `w-prijava.dc.html` — Prijava
- `w-oprema.dc.html` — Pregled opreme
- `w-oprema-detalj.dc.html` — Detalj opreme, statusi i kontrole
- `w-oprema-dodaj.dc.html` — Dodavanje opreme
- `w-oprema-izmena.dc.html` — Izmena opreme
- `w-status.dc.html` — Promena statusa opreme
- `w-iznajmljivanja.dc.html` — Pregled iznajmljivanja
- `w-iznajmljivanje-detalj.dc.html` — Detalj iznajmljivanja
- `w-zatvaranje.dc.html` — Zatvaranje iznajmljivanja
- `w-uplata.dc.html` — Evidencija uplate
- `w-kalendar.dc.html` — Kalendar rezervacija
- `w-prijave.dc.html` — Prijave problema
- `w-prijava-detalj.dc.html` — Detalj prijave i odluka
- `w-odluka.dc.html` — Potvrda odluke
- `w-kontrola.dc.html` — Spisak za kontrolu
- `w-kontrola-modal.dc.html` — Evidencija kontrole
- `w-profil.dc.html` — Profil i lozinka

### Other files

- `canvas.json` — the canvas: its pages, where each artboard sits, its notes and shapes
- `assets/` — files uploaded to the design (images, fonts, media)
- `_runtime/` — what runs the pages in a browser; not part of the design

## Uploaded files

Images, fonts and media uploaded to the design are written once each under
`assets/` — 2 in this export — and the exported files refer to them there. A
reference a script puts together while the page runs (for example
`"/_blob/" + id`) is not rewritten and does not load from this folder.

A page in a subfolder may not show an upload that reaches it through a script, a data
file or an imported component, because those files link to `assets/` from a different folder.

## Viewing

To view a page, start a local web server in this folder (for example `python3 -I -m http.server`), then open an artboard’s `.dc.html` file through it. Opening the file directly may not work, because some browsers block its scripts.

## Left out of this export

The export never includes hidden files (files whose names start with a dot) or
files the editor keeps for its own use.
