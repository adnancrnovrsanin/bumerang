# Bumerang

Iznajmljivanje tehničke opreme fakulteta: veb aplikacija za administratora i
mobilna aplikacija za korisnike, nad jednim Convex backendom.

## Struktura

```
apps/admin/        Next.js veb aplikacija (uloga Administrator)
apps/mobile/       Expo mobilna aplikacija (uloga Korisnik)
packages/backend/  Convex backend: šema, funkcije, auth. Jedini koji se deploy-uje.
docs/              Analiza zahteva, wireframe-ovi, implementirane specifikacije (specs/), odluke (adr/) i beleške (notes/)
CONTEXT.md         Domenski rečnik pojmova
```

Obe aplikacije su klijenti istog backenda i importuju njegov API iz
`@bumerang/backend/convex/_generated/api`. `npx convex dev` i
`npx convex deploy` se pokreću **samo** iz `packages/backend`: svaki push
zamenjuje sve funkcije i šemu na deploymentu.

## Pokretanje

```bash
bun install            # traži HEROUI_AUTH_TOKEN u .env.local u korenu
bun run dev:backend    # convex dev, u jednom terminalu
bun run dev:admin      # next dev na http://localhost:3000, u drugom
bun run dev:mobile     # expo dev za mobilnu aplikaciju
```

Env fajlovi (šabloni su u `.env.example` pored svakog):

- `.env.local` u korenu: `HEROUI_AUTH_TOKEN`
- `packages/backend/.env.local`: piše ga `convex dev`
- `apps/admin/.env.local`: `NEXT_PUBLIC_CONVEX_URL` i `NEXT_PUBLIC_CONVEX_SITE_URL`
  iz `packages/backend/.env.local`

## Početni podaci i administrator

Administrator se ne registruje. Za kompletan razvojni skup podataka (administrator `admin` / `admin1234`, 3 korisnika, stalno mesto preuzimanja i 10 primeraka opreme sa probnim PNG fotografijama), iz `packages/backend` pokreni idempotentni seed:

```bash
cd packages/backend
npx convex run seed:seedDev '{}'
# ili za čisto ponovno punjenje dev baze:
npx convex run seed:seedDev '{"reset":true}'
```

Za kreiranje ili reset lozinke pojedinačnog administratorskog naloga (sva polja profila su obavezna):

```bash
cd packages/backend
npx convex run seed:createAdmin '{"username":"admin","password":"...","firstName":"Ana","lastName":"Petrović","email":"admin@etf.bg.ac.rs","phone":"+381601112233"}'
```
