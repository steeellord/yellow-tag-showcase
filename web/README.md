# Yellow Tag — website & API

Next.js 15 (App Router) site and REST API for Yellow Tag. See the [main README](../README.md) for the full overview.

```bash
cp .env.example .env.local   # fill in your own Supabase + Clerk values
npm install
npx prisma migrate deploy
npm run dev
```

Unit checks (no database needed): `node scripts/test-cost.mjs`, `node scripts/test-price-flow.mjs`, `node scripts/test-geo.mjs`.
