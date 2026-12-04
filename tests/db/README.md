# Database tests

They check the schema, constraints, privileges and Row Level Security in
`supabase/migrations/`. Each test runs inside a transaction that is rolled back.

- **CI:** a real local Supabase stack (`supabase start`), then `npm run test:db`.
- **Your computer with Docker:** `supabase start`, then
  `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:db`.
- **Plain Postgres, no Docker:** point `DATABASE_URL` at a throwaway database,
  run `scripts/db-reset-local.sh` (it applies `supabase-shim.sql`, the
  migrations and the synthetic seed), then `npm run test:db`.

Never point `DATABASE_URL` at a production database.
