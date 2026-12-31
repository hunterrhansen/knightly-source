"""Build the starter opening repertoires (scripts/repertoires/*.txt -> *.pgn).

    uv run python scripts/generate_repertoires.py GAMES.txt OPENINGS.tsv [--only london-white]

The .txt specs hold the hand-written lines and explanations. Everything else is added here:
the replies people actually play, found in GAMES (one game per line: result letter w/d/b, then
SAN moves, made by extract_opening_games.py from the Lichess standard export at
database.lichess.org, CC0), and an answer to each: the first of the spec's `prefer` setup moves
within SETUP_MARGIN of Stockfish's best, otherwise the most played move within MARGIN. A spec's
optional `only` moves keep its tree inside that opening; `skip` leaves one out,
and `reach` replaces REACH. OPENINGS is the five
lichess-org/chess-openings TSV files joined together (CC0), used for line names.

Every one of the learner's moves is checked by Stockfish, hand-written ones included; those that
lose more than WARN are printed for review. One PGN game per line, the hand-written lines first
and the rest by how often they come up, because new decisions are introduced in import order.
"""

import argparse
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from queue import SimpleQueue

import chess
import chess.engine
import chess.pgn

HERE = Path(__file__).parent / "repertoires"
SHARE, REACH, GAMES = 0.06, 0.006, 12  # a reply's share here, the line's overall share, games seen
LAST_PLY, MIN_TREE = 15, 5
NODES = 900_000
# Centipawns: a natural move, a move of the opening's own setup, a loss to report, a mistake.
MARGIN, SETUP_MARGIN, WARN, SWING = 30, 45, 45, 120
TOKEN = re.compile(r"\{([^}]*)\}|(\S+)")


def key(board):
    return board.epd(en_passant="legal")


def read_spec(path):
    head, lines = {}, []
    for raw in path.read_text().splitlines():
        if raw.startswith("["):
            name, text = raw[1:].split("] ", 1)
            moves = []
            for comment, san in TOKEN.findall(text):
                if san:
                    moves.append([san, ""])
                else:
                    moves[-1][1] = comment
            lines.append((name, moves))
        elif raw.strip():
            field, value = raw.split(": ", 1)
            head[field] = value
    return head, lines


def read_games(path, firsts):
    """Moves played from each position, transpositions merged: {key: {uci: [games, w, d, b]}}."""
    games = []
    for raw in path.read_text().splitlines():
        result, *moves = raw.split()
        if moves and moves[0] in firsts:
            games.append((moves, "wdb".index(result)))
    stats = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0]))
    stack = [(chess.Board(), games)]
    while stack:
        board, group = stack.pop()
        ply = board.ply()
        children = defaultdict(list)
        for game in group:
            if len(game[0]) > ply:
                children[game[0][ply]].append(game)
        for san, played in children.items():
            try:
                move = board.parse_san(san)
            except ValueError:
                continue
            row = stats[key(board)][move.uci()]
            row[0] += len(played)
            for _, result in played:
                row[1 + result] += 1
            if len(played) >= MIN_TREE:
                after = board.copy(stack=False)
                after.push(move)
                stack.append((after, played))
    return stats


class Engines:
    def __init__(self, count):
        self.free, self.all, self.pool = SimpleQueue(), [], ThreadPoolExecutor(count)
        for _ in range(count):
            engine = chess.engine.SimpleEngine.popen_uci("stockfish")
            engine.configure({"Threads": 1, "Hash": 64})
            self.all.append(engine)
            self.free.put(engine)

    def look(self, board, wanted):
        """{uci: centipawns for the side to move} for the best moves and the wanted one."""
        engine = self.free.get()
        try:
            found = {}
            for info in engine.analyse(board, chess.engine.Limit(nodes=NODES), multipv=5, game=object()):
                found[info["pv"][0].uci()] = info["score"].relative.score(mate_score=10000)
            if wanted and wanted not in found:
                info = engine.analyse(
                    board, chess.engine.Limit(nodes=NODES // 2), root_moves=[chess.Move.from_uci(wanted)], game=object()
                )
                found[wanted] = info["score"].relative.score(mate_score=10000)
            return found
        finally:
            self.free.put(engine)

    def close(self):
        for engine in self.all:
            engine.quit()


def pawns(score):
    return "winning" if score > 900 else f"{score / 100:+.1f}"


class Repertoire:
    """One spec grown into a tree, then written out as a line per game."""

    def __init__(self, path, games_path, names, engines):
        self.path, self.names, self.engines = path, names, engines
        self.head, written = read_spec(path)
        self.side = self.head["side"] == "w"
        self.prefer = self.head["prefer"].split()
        self.only, self.skip = self._opening("only"), self._opening("skip")
        self.reach = float(self.head.get("reach", REACH))
        self.book, self.notes, self.chapters = defaultdict(list), {}, []
        for name, moves in written:
            self._learn(name, moves)
        for here, moves in self.book.items():
            if chess.Board(here + " 0 1").turn == self.side and len(moves) > 1:
                print("  two answers to one position:", here, moves)
        self.stats = read_games(games_path, {moves[0][0] for _, moves in written})
        self.best = {}  # learner positions: {uci: centipawns}

    def _opening(self, field):
        board = chess.Board()
        return [board.push_san(san).uci() for san in self.head.get(field, "").split()]

    def _learn(self, name, moves):
        board, ucis = chess.Board(), []
        for san, comment in moves:
            move, here = board.parse_san(san), key(board)
            if move.uci() not in self.book[here]:
                self.book[here].append(move.uci())
            if comment:
                self.notes[here, move.uci()] = comment
            board.push(move)
            ucis.append(move.uci())
        self.chapters.append((name, ucis))
        if board.turn == self.side:
            print(f"  {name}: ends on the opponent's move")

    def _played(self, here, uci):
        """How often `uci` is chosen here: (games, share)."""
        rows = self.stats[here] if here in self.stats else {}
        count = rows[uci][0] if uci in rows else 0
        return count, count / sum(r[0] for r in rows.values()) if count else 0.0

    def _wanted(self, board):
        """The written answer, or the first setup move that is legal here."""
        if self.book.get(key(board)):
            return self.book[key(board)][0]
        for san in self.prefer:
            try:
                return board.parse_san(san).uci()
            except ValueError:
                continue
        return None

    def _answer(self, board, scores):
        here, top, wanted = key(board), max(scores.values()), self._wanted(board)
        if self.book.get(here) or (wanted and scores[wanted] >= top - SETUP_MARGIN):
            return wanted
        close = [m for m, s in scores.items() if s >= top - MARGIN]
        return max(close, key=lambda m: (self._played(here, m)[0], scores[m]))

    def _replies(self, after, reach, extra):
        """The opponent's moves worth an answer, with their share of games."""
        if after.ply() < len(self.only):
            yield self.only[after.ply()], 1.0
            return
        there = key(after)
        mine = self.book.get(there, [])
        for uci in dict.fromkeys([*mine, *(self.stats[there] if there in self.stats else [])]):
            if [m.uci() for m in after.move_stack] + [uci] == self.skip:
                continue
            count, share = self._played(there, uci)
            common = count >= GAMES and share >= SHARE and reach * share >= self.reach
            if uci in mine or (common and after.ply() < LAST_PLY and extra < 5):
                yield uci, max(share, 0.002)

    def grow(self):
        """Breadth first, so a position reached two ways is answered on its shorter path."""
        level, seen, lines = [], set(), []
        for first in [None] if self.side else dict.fromkeys(ucis[0] for _, ucis in self.chapters):
            board = chess.Board()
            if first:
                board.push_uci(first)
            level.append((board, [first] if first else [], 1.0, 0))
        while level:
            level = [n for n in level if not (key(n[0]) in seen or seen.add(key(n[0])))]
            looks = self.engines.pool.map(lambda n: self.engines.look(n[0], self._wanted(n[0])), level)
            following = []
            for (board, moves, reach, extra), scores in zip(level, list(looks), strict=True):
                self.best[key(board)] = scores
                answer = self._answer(board, scores)
                extra = 0 if self.book.get(key(board)) else extra + 1
                after = board.copy()
                after.push_uci(answer)
                grown = False
                for uci, share in self._replies(after, reach, extra):
                    reply = after.copy()
                    reply.push_uci(uci)
                    if not reply.is_game_over() and key(reply) not in seen:
                        grown = True
                        following.append((reply, [*moves, answer, uci], reach * share, extra))
                if not grown:
                    lines.append((reach, [*moves, answer]))
            level = following
        return [ucis for _, ucis in sorted(lines, reverse=True, key=lambda f: f[0])]

    def order(self, grown):
        """Written lines first; a grown line is named for where it leaves the lines before it."""
        done, ordered = [ucis for _, ucis in self.chapters], list(self.chapters)
        for ucis in grown:
            if any(have[: len(ucis)] == ucis for have in done):
                continue
            shared = max(sum(1 for _ in _common(ucis, have)) for have in done)
            board, name, split = chess.Board(), "", ""
            for i, uci in enumerate(ucis):
                if i == shared:
                    split = f", {i // 2 + 1}.{'' if board.turn else '..'}{board.san(chess.Move.from_uci(uci))}"
                board.push_uci(uci)
                name = self.names.get(board.epd(), name)
            done.append(ucis)
            ordered.append((name + split, ucis))
        return ordered

    def note(self, board, uci, before):
        here = key(board)
        if (here, uci) in self.notes:
            return self.notes[here, uci]
        share = self._played(here, uci)[1]
        if board.turn == self.side:
            scores = self.best[here]
            kind = "The usual move" if share >= 0.3 else "A sound move"
            if scores[uci] == max(scores.values()):
                kind = "Stockfish's first choice"
            return f"{kind} ({pawns(scores[uci])} for you)."
        if not board.move_stack:
            return ""  # only games with this first move were read, so a share would mislead
        after = board.copy()
        after.push_uci(uci)
        now = self.best.get(key(after))
        text = f"Played in {share:.0%} of games here." if share >= 0.005 else ""
        if now and before is not None and max(now.values()) - before >= SWING:
            text = f"{text} This is a mistake: you are now {pawns(max(now.values()))}."
        return text.strip()

    def _check(self, name, board, uci, scores, warned):
        loss = max(scores.values()) - scores[uci]
        if loss > WARN and key(board) not in warned:
            warned.add(key(board))
            top = max(scores, key=scores.get)
            played, better = (board.san(chess.Move.from_uci(m)) for m in (uci, top))
            print(
                f"  check {name}: {board.fullmove_number}. {played} {pawns(scores[uci])}, "
                f"best {better} {pawns(scores[top])}"
            )

    def write(self):
        ordered, out, warned, decisions = self.order(self.grow()), [], set(), set()
        for name, ucis in ordered:
            game = chess.pgn.Game()
            game.headers.clear()
            game.headers["Event"], game.headers["Result"] = name, "*"
            node, board, before = game, chess.Board(), None
            for uci in ucis:
                node = node.add_variation(chess.Move.from_uci(uci), comment=self.note(board, uci, before))
                if board.turn == self.side:
                    before = self.best[key(board)][uci]
                    decisions.add(key(board))
                    self._check(name, board, uci, self.best[key(board)], warned)
                board.push_uci(uci)
            out.append(str(game))
        self.path.with_suffix(".pgn").write_text("\n\n".join(out) + "\n")
        print(f"{self.head['title']}: {len(ordered)} lines ({len(self.chapters)} written), {len(decisions)} decisions")


def _common(a, b):
    for x, y in zip(a, b, strict=False):
        if x != y:
            return
        yield x


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("games", type=Path)
    parser.add_argument("openings", type=Path)
    parser.add_argument("--only", nargs="*")
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()
    names = {}
    for row in args.openings.read_text().splitlines():
        eco, name, pgn = (row.split("\t") + ["", ""])[:3]
        if eco == "eco" or not pgn:
            continue
        board = chess.Board()
        for san in pgn.split():
            if not san[0].isdigit():
                board.push_san(san)
        names[board.epd()] = name
    engines = Engines(args.workers)
    try:
        for path in sorted(HERE.glob("*.txt")):
            if not args.only or path.stem in args.only:
                print(path.stem)
                Repertoire(path, args.games, names, engines).write()
    finally:
        engines.close()


if __name__ == "__main__":
    main()
