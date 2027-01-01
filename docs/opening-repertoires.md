# Opening repertoires

Twelve openings ship inside the app. They need no server, connection or account:
`/openings` (`?today=1` for the day's reviews) opens from Today, and from sign-in when signed out or when Knightly
cannot be reached.

| White | Black |
| --- | --- |
| London System, Queen's Gambit, Italian Game, Ruy Lopez, 1.e4 Other Defenses | King's Indian, Pirc, Modern, Accelerated Dragon, Caro-Kann, French, Petrov |

The Italian and Ruy Lopez cover only 1.e4 e5. "1.e4 Other Defenses" completes either
with White's answers to the Sicilian, French, Caro-Kann, Scandinavian and the rest.
The Petrov also answers White's other tries after 1.e4 e5.

## Learning

Every mode uses the layout puzzles use: the coach above one board and one bar of actions.
Options holds Flip, Analyse, Restart and the opening's lines, where the mode also changes. You play every one of your moves. The
board marks the answer, and after a short pause the opponent replies and the line goes on
by itself; no sheet opens and there is no Continue.

- **Learn** shows each move with an arrow and its note, to be played. It never affects scheduling.
- **Practice** asks for your moves in a line from memory.
- **Review** asks the positions due today, then new ones, once each.

A move is right when it is the one this opening plays; another good move is still
"not your opening's move". It is taken back for another try, and after two wrong tries an
arrow shows the move. Hint (the piece and the note) and Show move count as forgetting.
Analyse needs an account and is offered in Learn and once a line or review is complete,
never while a move is asked for.

## Scheduling

Each position is remembered once per opening, however many lines reach it. The first
answer of the day to a new or due position sets its schedule: Easy when right within
10 seconds, otherwise Good, and Again for a wrong answer, hint or shown solution.
Retries and practice ahead change nothing. Days are the device's local days.

Ten new moves a day are shared by all openings, and the learner chooses where to use
them. Due reviews are never held back. Practice can go past the ten.

`src/lib/fsrs.ts` ports the backend's FSRS-6 scheduler with its default weights; its
test holds results recorded from py-fsrs.

## Progress on the device

Each position has one AsyncStorage entry, `knightly.openings.v1/<opening>/<position>`,
holding its memory, due date and every scheduled answer. The position is the first four
FEN fields, so editing notes or adding lines keeps progress. Progress belongs to the
device, not an account, and signing out keeps it. It does not sync yet: the entries
are shaped to become an opening card and append-only review records in the
Supabase data move.

## Changing the lines

`backend/scripts/repertoires/*.txt` hold the hand-written lines and notes. Edit those,
never the `.pgn` beside them, then run these with `uv run python` (`backend/` is their project):

1. `backend/scripts/extract_opening_games.py` once, to make the games list from a Lichess month (CC0).
2. `backend/scripts/generate_repertoires.py`, which adds the replies common in games rated
   1400-2100 and checks every learner move with Stockfish.
3. `backend/scripts/bundle_repertoires.py`, which writes `src/features/openings/repertoires.json`.

New moves are introduced in line order, so put the most important lines first. A new
opening also needs a place in the bundler's `ORDER`. No course content from other
sites is used. Importing your own PGN is not supported.
