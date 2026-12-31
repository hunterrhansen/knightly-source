"""Pack the generated repertoires into the app (scripts/repertoires/*.pgn -> repertoires.json).

    uv run python scripts/bundle_repertoires.py

Run it after generate_repertoires.py. The app teaches from this file alone, so openings need
no server. Lines share most of their moves, so each repertoire is a list of moves pointing at
the move before them, and each line is a name and its last move.
"""

import json
from pathlib import Path

import chess.pgn

HERE = Path(__file__).parent / "repertoires"
OUTPUT = Path(__file__).parents[2] / "src/features/openings/repertoires.json"
# The order the app lists them in.
ORDER = [
    "london-white",
    "queens-gambit-white",
    "italian-white",
    "ruy-lopez-white",
    "e4-other-defenses-white",
    "kings-indian-black",
    "pirc-black",
    "modern-black",
    "accelerated-dragon-black",
    "caro-kann-black",
    "french-black",
    "petrov-black",
]


def pack(name):
    spec = (HERE / f"{name}.txt").read_text().splitlines()
    head = dict(raw.split(": ", 1) for raw in spec if raw.startswith(("title: ", "side: ")))
    moves, lines, index = [], [], {}
    with (HERE / f"{name}.pgn").open() as pgn:
        while (game := chess.pgn.read_game(pgn)) is not None:
            if game.errors:
                raise ValueError(f"{name}: {game.errors[0]}")
            last, node = -1, game
            while (node := node.next()) is not None:
                uci = node.move.uci()
                if (last, uci) not in index:
                    index[last, uci] = len(moves)
                    # A FEN names an en passant square only when the capture is legal.
                    fen = node.board().fen()
                    moves.append([last, uci, node.san(), fen, " ".join(node.comment.split())])
                last = index[last, uci]
            lines.append([game.headers["Event"], last])
    return {"id": name, "title": head["title"], "side": head["side"], "lines": lines, "moves": moves}


def bundle():
    if sorted(ORDER) != sorted(path.stem for path in HERE.glob("*.pgn")):
        raise ValueError("ORDER must name every repertoire once.")
    packed = [pack(name) for name in ORDER]
    return json.dumps(packed, ensure_ascii=False, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    OUTPUT.write_text(bundle())
