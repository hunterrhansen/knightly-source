"""The openings the app ships."""

import json
import sys
from pathlib import Path

import chess

sys.path.insert(0, str(Path(__file__).parents[1] / 'scripts'))
import bundle_repertoires  # noqa: E402


def test_the_app_has_the_current_repertoires():
    assert bundle_repertoires.OUTPUT.read_text() == bundle_repertoires.bundle()


def test_each_position_has_one_answer_and_every_line_is_legal():
    """The app accepts exactly one move per position, whichever line reaches it."""
    for course in json.loads(bundle_repertoires.OUTPUT.read_text()):
        answers = {}
        for parent, uci, san, fen, _ in course['moves']:
            board = chess.Board() if parent < 0 else chess.Board(course['moves'][parent][3])
            if board.turn == (course['side'] == 'w'):
                key = ' '.join(board.fen().split()[:4])
                assert answers.setdefault(key, uci) == uci, f"{course['id']}: {key}"
            assert board.parse_san(san).uci() == uci
            board.push_uci(uci)
            assert board.fen() == fen
        assert len(answers) >= 50
        for _, last in course['lines']:
            side_to_move = course['moves'][last][3].split()[1]
            assert side_to_move != course['side'], f"{course['id']}: a line must end on the learner's move"
