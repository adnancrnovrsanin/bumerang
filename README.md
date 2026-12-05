# Bumerang

Iznajmljivanje tehničke opreme fakulteta: veb aplikacija za administratora i
mobilna aplikacija za korisnike, nad jednim Convex backendom.

## Struktura

```
apps/admin/        Next.js veb aplikacija (uloga Administrator)
apps/mobile/       Expo mobilna aplikacija (uloga Korisnik), planirana
packages/backend/  Convex backend: šema, funkcije, auth. Jedini koji se deploy-uje.
docs/              Analiza zahteva i wireframe-ovi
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
```

Env fajlovi (šabloni su u `.env.example` pored svakog):

- `.env.local` u korenu: `HEROUI_AUTH_TOKEN`
- `packages/backend/.env.local`: piše ga `convex dev`
- `apps/admin/.env.local`: `NEXT_PUBLIC_CONVEX_URL` i `NEXT_PUBLIC_CONVEX_SITE_URL`
  iz `packages/backend/.env.local`

## Test administrator

Administrator se ne registruje. Nalog se pravi iz `packages/backend`:

```bash
cd packages/backend
npx convex run seed:createAdmin '{"username":"admin","password":"..."}'
```
