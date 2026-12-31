-- These legacy tables belong to the server-side Python backend.
-- Keep backend roles intact and exclude browser and mobile clients.
revoke all on table public.users, public.schema_migrations, public.lichess_puzzles from anon, authenticated;
