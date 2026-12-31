"""Opening moves for generate_repertoires.py, from a Lichess standard month (CC0) on stdin.

    curl -s https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst \\
      | zstd -dc | uv run python scripts/extract_opening_games.py GAMES.txt 240

Reads for the given number of seconds, then stops: nothing but the first 26 plies of rated
blitz, rapid and classical games between players rated 1400-2100 is kept, without names.
"""

import re
import sys
import time

clean = re.compile(rb"\{[^}]*\}|\d+\.+|[?!]+|\$\d+")
want = (b"1. d4", b"1. e4", b"1. c4", b"1. Nf3")
out = open(sys.argv[1], "wb")
end = time.time() + float(sys.argv[2])
n = kept = 0
ok = True
elo = 0
for line in sys.stdin.buffer:
    if line[:1] == b"[":
        if line.startswith(b"[Event "):
            ok = b"Rated" in line and (b"Blitz" in line or b"Rapid" in line or b"Classical" in line)
        elif ok and (line.startswith(b"[WhiteElo") or line.startswith(b"[BlackElo")):
            v = line.split(b'"')[1]
            ok = v.isdigit() and 1400 <= int(v) <= 2100
        elif line.startswith(b"[Result"):
            res = line.split(b'"')[1]
    elif line[:2] == b"1.":
        n += 1
        if ok and line.startswith(want):
            t = clean.sub(b" ", line[:2600]).split()[:26]
            if len(t) >= 10:
                out.write(
                    {b"1-0": b"w", b"0-1": b"b"}.get(res, b"d")
                    + b" "
                    + b" ".join(x for x in t if x not in (b"1-0", b"0-1", b"1/2-1/2"))
                    + b"\n"
                )
                kept += 1
        if n % 20000 == 0 and time.time() > end:
            break
print("games read", n, "kept", kept)
