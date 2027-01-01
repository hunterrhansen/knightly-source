# Moving saved data to Supabase

Status: **Accepted scope: saved data first.** The main account's
5,066 records are loaded into Supabase staging and read back complete (December 30).
Production is untouched. The app reads games and saved analysis from the records, practices due
positions and threats, and saves answers, reviews and streaks. Replaces the Oracle VM as the home
of accounts, games and learning progress. Hosting background is in
[current status](../status.md).

## Goal

Your games, analysis, cards and review history work on the phone and web without
a Knightly server, and sync through Supabase when online, within its free plan.

## What was rescued

Source: the verified December 6 production dump (kept outside git). Measured in a
temporary local database:

| Data | Rows | Decision |
| --- | --- | --- |
| Games, with analysis totals | 824 | Move |
| Analyzed moves | 52,858 | Move, packed per game |
| Mistake cards (98 practised) and their reviews | 1,534 / 196 | Move with schedules |
| Threat cards (26 practised) and their reviews | 1,160 / 62 | Move with schedules |
| Puzzle attempts, puzzle feedback | 366 / 61 | Move |
| Game reviews, unannounced answers | 12 / 11 | Move |
| Daily activity, settings, chess accounts | 23 / 17 / 4 | Move |
| Player names and avatars, saved engine lines | 722 / 36 | Move; can be rebuilt |
| Rating snapshots | 266 | Move; history cannot be rebuilt |
| Lichess puzzle library | 108,170 | Not per-user: ship as static files |
| Jobs, runs, sync cursors, migration list | – | Leave in the dump |

Per-user data is about 16 MB in the old tables (about 5 MB compressed as records) and the
puzzle library 25 MB. The free plan allows
500 MB of database and 5 GB of downloads a month.

There are two users: one with 804 games, one with 20. Each sees only their own.

## One table of records

The old schema assumes one server assigning integer IDs. Devices working offline
need IDs they can create themselves. Everything is therefore a record with an
owner, kind, ID, time and JSON data in
[records.sql](../../infra/supabase/records.sql), with one access rule and one sync
function. The merge rule depends on the kind:

| Kinds | ID | Merge rule |
| --- | --- | --- |
| `game`: details, moves and analysis together | `source:source_id` | newest wins |
| `mistake_card`, `threat_card`: schedule state | game and ply | newest wins |
| `setting`, `account`, `player`, `puzzle_feedback`, `rating_snapshot` | natural key | newest wins |
| `card_review`, `threat_review`, `puzzle_attempt`, `game_review`, `unannounced_answer` | device-made | append only |
| `day` | local date | completed flags are never unset |

- `owner_id` is the Clerk user ID, with row-level security. The table sits in the
  unexposed `knightly_data` schema; clients call `knightly_sync.sync_records`.
- Old reviews keep fixed IDs such as `legacy:card_review:123`, so loading twice
  cannot duplicate them.
- Sync returns only records changed since a server-assigned revision, in pages.
  Device times ahead of the server are clamped so a wrong clock cannot win forever.
- Not covered yet: removing records, such as when an account is deleted. Required
  before production.

- A linked account's ratings are saved once a day while games are checked
  (`rating_snapshot`, `source:handle/day`), because the sites do not keep all of
  them: by speed, Lichess puzzles, and Chess.com's highest and lowest puzzle rating.
  Nothing shows them yet. Other profile data is not saved; it can be fetched again.

## Practice on the device

- An answer is saved on the device first and sent with the next sync. Its ID is the
  position and local day, so a position has one graded answer a day across devices.
- The scheduler is the ported FSRS with the old backend's settings. The small random
  spread of due dates is derived from the position, so the date shown is the date saved.
- A move without a prepared grade is judged by the device's Stockfish at depth 14 against
  the saved evaluation. On 36 borderline moves it agreed with a depth-24 desktop search on
  26; the prepared grades agreed on 13. A failed search is never saved as a wrong answer.
- A lesson is ten places, laid out by the [puzzle
  mix](2026-10-11-daily-practice-design.md#puzzle-settings). If one kind of puzzle runs
  out, the other fills its places.
- 18,873 puzzles come with the app (0.7 MB compressed), spread evenly over themes,
  openings and difficulty by `scripts/puzzle-library.mjs`, then
  `scripts/puzzle-openings.mjs`. A first try is one record per puzzle, so two
  devices cannot count it twice.
- Not made on the device: written coaching for new positions and puzzles, multi-move
  solutions for new mistakes (they ask for the first move), and FSRS fitted to your answers.

## New games on the device

- `src/lib/chess-sites.ts` reads the public APIs of Chess.com (a month at a time) and
  Lichess (100 games at a time), one request at a time, waiting after a rate limit.
  Both allow calls from a browser page. Chess.com's answers can be up to a day old.
- A game's ID is the site's own, so a repeat import, a second device or a rescued game
  never makes a duplicate. Games are saved together with the place to go on from, so
  an interrupted import continues there.
- A new account imports 24 months. Accounts are checked on opening the app when the last
  check is over 12 hours old, or when asked. Only standard chess is imported.
- The newest 100 games are analyzed on the device, newest first, at 500,000 positions a
  move by default (a setting). The engine, that number and the time are saved with each
  game; an existing analysis is never replaced. Practice and review searches go first.
- The labels, accuracy, tactic names and habits are ports of the old backend's; from the
  saved evaluations they give the same result for all 51,203 rescued moves.
- It runs only while the app is open.

## Loading steps

Each step needs approval before it touches a hosted database.

1. **Local (done).** `infra/supabase/rescue/convert.sh DUMP NEW_OUTPUT_DIR` restores the
   dump into a throwaway Postgres, applies the tables, runs the access and merge
   checks, converts, then rebuilds every row of the 17 per-user tables and compares
   it with the original in both directions. It also loads each account twice and
   syncs it back out. Output is one private CSV per account.
2. **Staging (loaded; live sign-in not tested).** Save a copy of the current staging database (it holds an older
   737-game copy). Apply `records.sql` beside the old tables and use
   [load.sql](../../infra/supabase/rescue/load.sql) to load only the 804-game user, mapped to a Clerk *development* account: production and
   development Clerk IDs differ.
3. **App (in progress).** Done: records download to the device and the games list,
   filters and game review read them, offline included. The answers match the old
   backend's for all 804 games (lists under 20 filters, details, 4,969 saved lines).
   Practice, answers, finished reviews and streaks also work, offline included. Over 13
   simulated days and 318 answers the queues, grades, due dates, memory state and streaks
   equal the old backend's. Two simulated devices agree after syncing through `records.sql`.
   Next: two real devices offline and online, account switching and a
   second user's isolation.
4. **Production.** See the [cutover list](#production-cutover).

`infra/supabase/rescue/load-staging.sh` does step 2 in one run. It refuses any other
project, asks for the password without showing or saving it, and stops unless the
backup contains the old games. Rolling back means dropping the `knightly_data` schema and `sync_records`;
the dump, R2 backups and Oracle disks stay until production has run for a month.

## What data alone does not restore

The old backend also did work that must move into the app or be dropped:

| Work | Proposal |
| --- | --- |
| Games, saved analysis, Progress and the path | Done |
| Practice, grading, scheduling, streaks | Done |
| Puzzles, "Your move", lesson intros, testing out of a post | Done |
| Import from Lichess and Chess.com, analysis of new games | Done |
| Settings and export | Done; the export is one JSON file |
| Account deletion | Not done: the app says so. Needs record removal on the server |
| Written coaching for new positions | Later |

## Production cutover

Nothing here is done; each step needs approval.

1. Add record removal to `records.sql` and wire account deletion. App Store review
   requires in-app deletion.
2. Replace the stopped nightly backups: a scheduled GitHub Action that runs `pg_dump` and
   puts an encrypted copy in the existing R2 bucket. It would also keep a free project from
   pausing for inactivity. Restore one copy before relying on it.
3. Check the organization's Supabase usage page. The quota grace period ended November 16,
   2026, so going over a free limit can block requests.
4. Resume the production project (possible until December 2, 2027), copy what it holds,
   apply `records.sql`, and add production Clerk as its sign-in provider.
5. Load both users under their production Clerk IDs and compare counts.
6. Remove the `DEPLOY_HOST` setting that lets `deploy.yml` reach for the old Oracle
   address, then point the website's domain at Expo Hosting.
7. Release the web and iPhone builds with production settings.

## Risks

- Free projects pause after about a week of low activity. Practice continues
  offline, but sync stops until someone resumes the project.
- Supabase's grace period for this organization ended November 16, 2026: exceeding a
  free quota can now block requests. Staging used 99 MB of 500 MB before the load.
- On-device analysis may grade moves differently from the server. Store the engine
  and version with each analysis and never overwrite rescued analysis silently.
- Opening progress ([PR #368](https://github.com/hunterrhansen/knightly/pull/368)) is kept
  per device, not per account. Syncing it needs an opening card kind and an append-only
  opening review kind here.

## Decision needed

Whether to load the 20-game user in production (recommended: yes).
