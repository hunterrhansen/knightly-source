/** The course: the posts of the path in order, each a few lessons learned
 * together. The order is the Steps Method's (backend curriculum.py). */
export type Lesson = {
  key: string;
  name: string;
  track: string;
  step: string;
  /** Lichess puzzle themes that practice it. A lesson with none is practiced
   * by taking loose pieces in your own games. */
  themes: string[];
};
export type Post = { key: string; name: string; lessons: Lesson[] };

type Row = [
  key: string,
  name: string,
  track: string,
  step: string,
  themes: string,
];

// biome-ignore format: one lesson a line
const course: [key: string, name: string, lessons: Row[]][] = [
  ['board-vision', 'What the board is saying', [
    ['board-vision', 'Board vision', 'defence', '1+', ''],
    ['attack-defend', 'Attacking and defending', 'defence', '1+', ''],
    ['exchange', 'The profitable exchange', 'tactic', '1', ''],
  ]],
  ['mate-in-one', 'Mate in one', [
    ['mate-in-one', 'Mate in one', 'mate', '1', 'mateIn1'],
    ['creating-mate', 'Mating with the queen', 'mate', '1+', 'queenMate mateIn1'],
  ]],
  ['loose-pieces', 'Pieces left loose', [
    ['winning-material', 'Winning material', 'tactic', '1+', 'hangingPiece'],
    ['activity', 'Activity', 'positional', '2', 'activity'],
  ]],
  ['double-attack', 'The double attack', [
    ['double-attack', 'Double attack', 'tactic', '2', 'fork'],
    ['double-attack-king', 'Double attack with other pieces', 'tactic', '2', 'fork doubleCheck'],
  ]],
  ['mate-in-two', 'Mate in two', [
    ['mate-in-two', 'Mate in two', 'mate', '2', 'mateIn2 backRankMate'],
    ['mating-rook', 'Mating with the rook', 'mate', '2', 'rookMate'],
  ]],
  ['the-pin', 'The pin', [
    ['pin', 'The pin', 'tactic', '2', 'pin'],
    ['golden-rules', 'The three golden rules', 'opening', '2', 'development centre castleEarly'],
  ]],
  ['remove-the-defender', 'Removing the defender', [
    ['eliminating-defence', 'Eliminating the defence', 'tactic', '2', 'capturingDefender'],
    ['opening-principles', 'The opening', 'opening', '2+', 'development centre castleEarly'],
  ]],
  ['discovered-attack', 'The discovered attack', [
    ['discovered-attack', 'Discovered attack', 'tactic', '2', 'discoveredAttack'],
  ]],
  ['defending-mate', 'Seeing mate coming', [
    ['defending-mate', 'Defending against mate', 'defence', '2', 'defensiveMove'],
    ['stalemate', 'Stalemate', 'endgame', '2+', 'stalemate'],
  ]],
  ['in-between', 'The in-between move', [
    ['intermezzo', 'The intermediate move', 'tactic', '2', 'intermezzo'],
    ['thinking-ahead', 'Thinking ahead', 'calculation', '2ta', 'short'],
  ]],
  ['pawn-endings', 'Pawn endings', [
    ['pawn-endings', 'Simple pawn endings', 'endgame', '2+', 'opposition pawnEndgame'],
    ['passed-pawn', 'Defending against a passed pawn', 'defence', '2+', 'advancedPawn'],
  ]],
  ['double-check', 'Discovered and double check', [
    ['discovered-check', 'Discovered check', 'tactic', '3', 'discoveredCheck'],
    ['double-check', 'Double check', 'tactic', '3', 'doubleCheck'],
  ]],
  ['pinned-pieces', 'Attacking a pinned piece', [
    ['attacking-pinned', 'Attacking a pinned piece', 'tactic', '3', 'pin'],
    ['defending-pin', 'Defending against a pin', 'defence', '3', 'defensiveMove'],
  ]],
  ['x-ray', 'X-ray and skewer', [
    ['x-ray', 'X-ray protection', 'tactic', '3', 'xRayAttack'],
    ['skewer', 'X-ray attack', 'tactic', '3', 'skewer'],
  ]],
  ['square-of-the-pawn', 'The square of the pawn', [
    ['square-of-pawn', 'The square of the pawn', 'endgame', '3', 'squareOfPawn'],
    ['promotion', 'Queening a pawn', 'endgame', '3', 'promotion'],
    ['key-squares', 'Key squares', 'endgame', '3', 'keySquares'],
  ]],
  ['mating-patterns', 'Mating patterns', [
    ['mating-nets', 'Mate after gaining access', 'mate', '3', 'arabianMate anastasiaMate bodenMate doubleBishopMate dovetailMate hookMate operaMate smotheredMate vukovicMate'],
    ['threats', 'Defending against a threat', 'defence', '3', 'defensiveMove'],
  ]],
  ['trapping', 'Trapping a piece', [
    ['trapping', 'Trapping a piece', 'tactic', '4+', 'trappedPiece'],
    ['mobility', 'Mobility', 'positional', '3', 'activity'],
  ]],
  ['luring', 'Luring and interference', [
    ['luring', 'Luring', 'tactic', '4', 'attraction'],
    ['interfering', 'Interference', 'tactic', '4', 'interference'],
    ['deflection', 'Luring away', 'tactic', '4', 'deflection'],
    ['clearing', 'Clearing', 'tactic', '4', 'clearance'],
  ]],
  ['defending-double-attack', 'Defending against a double attack', [
    ['defending-double-attack', 'Defending against a double attack', 'defence', '3', 'defensiveMove'],
    ['draw-3', 'Draw', 'endgame', '3', 'drawBasics stalemate'],
  ]],
  ['mini-plan', 'The mini plan', [
    ['mini-plan', 'Mini plan', 'positional', '3', 'activity weakPawn'],
    ['rook-pawn', 'The rook pawn', 'endgame', '3+', 'rookPawn'],
  ]],
  ['vulnerability-opening', 'Vulnerability in the opening', [
    ['vulnerability-opening', 'Vulnerability in the opening', 'opening', '3+', 'attackingF2F7 hangingPiece'],
    ['underpromotion', 'Underpromotion', 'endgame', '3+', 'underPromotion'],
  ]],
  ['pinning', 'Pinning', [
    ['development', 'Development', 'opening', '3+', 'development'],
    ['pinning', 'Pinning', 'tactic', '3+', 'pin'],
  ]],
  ['blocking', 'Blocking', [
    ['opening-advantage', 'Opening advantage', 'opening', '4', 'openLines'],
    ['blocking', 'Blocking', 'mate', '4', 'smotheredMate attraction'],
  ]],
  ['pin-luring', 'The pin: luring', [
    ['pin-luring', 'The pin: luring', 'tactic', '4', 'pin attraction'],
    ['passed-pawn-4', 'The passed pawn', 'endgame', '4', 'advancedPawn'],
  ]],
  ['the-magnet', 'The magnet', [
    ['eliminating-double-attack', 'Eliminating the defence: double attack', 'tactic', '4', 'capturingDefender'],
    ['magnet', 'The magnet', 'mate', '4', 'exposedKing sacrifice'],
  ]],
  ['weak-pawns', 'Weak pawns', [
    ['weak-pawns', 'Weak pawns', 'positional', '4', 'weakPawn'],
    ['material-advantage', 'Material advantage', 'endgame', '4', 'trade'],
  ]],
  ['attack-on-the-king', 'Attack on the king', [
    ['chasing-targeting', 'Chasing and targeting', 'tactic', '4', 'fork deflection'],
    ['king-attack-4', 'Attack on the king', 'mate', '4', 'kingsideAttack'],
  ]],
  ['seventh-rank', 'Seventh rank and endgame strategy', [
    ['seventh-rank-4', 'Seventh rank', 'endgame', '4', 'rookEndgame'],
    ['endgame-strategy', 'Endgame strategy', 'endgame', '4', 'zugzwang pawnEndgame'],
    ['queen-against-pawn', 'Queen against pawn', 'endgame', '4', 'queenVsPawn'],
  ]],
  ['attacking-the-king', 'Attacking the king', [
    ['attacking-king-4p', 'Attacking the king', 'mate', '4+', 'kingsideAttack exposedKing'],
    ['opening-traps', 'Vulnerability in the opening: traps', 'opening', '4+', 'attackingF2F7'],
  ]],
  ['interference-blocking', 'Interference and blocking', [
    ['interference-4p', 'Interference', 'tactic', '4+', 'interference'],
    ['blocking-4p', 'Blocking', 'mate', '4+', 'smotheredMate'],
    ['draws-4p', 'Draws', 'endgame', '4+', 'drawBasics'],
  ]],
  ['mini-plans', 'Mini-plans and batteries', [
    ['mini-plans-4p', 'Mini-plans', 'positional', '4+', 'activity weakPawn openFile strongSquare'],
    ['pawn-endings-4p', 'Pawn endings', 'endgame', '4+', 'pawnEndgame zugzwang'],
    ['batteries', 'Discovered attack', 'tactic', '4+', 'discoveredAttack discoveredCheck'],
  ]],
  ['endgame-technique', 'Endgame technique', [
    ['endgame-technique', 'Endgame technique', 'endgame', '4+', 'rookEndingWin'],
    ['chess-problems', 'Chess problems', 'calculation', '4+', 'quietMove'],
  ]],
  ['material-and-time', 'Material and time', [
    ['material-and-time', 'Material and time', 'positional', '5', 'gambit'],
    ['mate-5', 'Mate', 'mate', '5', 'mateIn3'],
  ]],
  ['breakthrough', 'Breakthrough', [
    ['breakthrough', 'Breakthrough', 'endgame', '5', 'advancedPawn pawnEndgame'],
    ['using-pawns', 'Using pawns', 'positional', '5', 'pawnPlay'],
  ]],
  ['pawn-race', 'Pawn race', [
    ['pawn-race', 'Pawn race', 'endgame', '5', 'promotion pawnEndgame'],
    ['seventh-rank-5', 'Seventh rank', 'endgame', '5', 'rookEndgame'],
  ]],
  ['discovery-and-pin', 'Discovered attack and pin', [
    ['discovered-attack-5', 'Discovered attack', 'tactic', '5', 'discoveredAttack clearance'],
    ['pin-5', 'Pin', 'tactic', '5', 'pin'],
  ]],
  ['rook-against-pawn', 'Rook against pawn', [
    ['opening-5', 'The opening', 'opening', '5', 'development centre castleEarly'],
    ['rook-against-pawn', 'Rook against pawn', 'endgame', '5', 'rookVsPawn'],
  ]],
  ['strong-square', 'Strong square', [
    ['strong-square', 'Strong square', 'positional', '5', 'strongSquare'],
    ['defending-5', 'Defending', 'defence', '5', 'defensiveMove'],
  ]],
  ['rook-endings', 'Rook endings', [
    ['rook-endings', 'Rook endings', 'endgame', '5', 'rookEndingWin rookEndingDraw'],
    ['king-attack-5', 'Attack on the king', 'mate', '5', 'kingsideAttack sacrifice'],
  ]],
  ['open-file', 'Open file', [
    ['open-file', 'Open file', 'positional', '5', 'openFile'],
    ['draw-5', 'Draw', 'endgame', '5', 'drawPieces'],
  ]],
  ['king-in-the-middle', 'King in the middle', [
    ['activity-5p', 'Activity', 'positional', '5+', 'activity'],
    ['pawn-endings-5p', 'Pawn endings', 'endgame', '5+', 'pawnEndgame zugzwang'],
    ['king-in-middle-5p', 'King in the middle', 'mate', '5+', 'exposedKing'],
  ]],
  ['wrong-bishop', 'The wrong bishop', [
    ['wrong-bishop', 'The wrong bishop', 'endgame', '5+', 'wrongBishop'],
    ['vulnerability-5p', 'Vulnerability', 'tactic', '5+', 'trappedPiece hangingPiece'],
    ['queen-endings', 'Queen endings', 'endgame', '5+', 'queenEndgame'],
  ]],
  ['zugzwang', 'Zugzwang', [
    ['defending-5p', 'Defending', 'defence', '5+', 'defensiveMove'],
    ['eternal-pins', 'Eternal pins', 'tactic', '5+', 'pin'],
    ['bishop-against-pawns', 'Bishop against pawns', 'endgame', '5+', 'bishopEndgame'],
    ['zugzwang', 'Zugzwang', 'endgame', '5+', 'zugzwang'],
  ]],
  ['citadel-gate', 'The king in the middle', [
    ['king-in-middle-6', 'The king in the middle', 'mate', '6', 'exposedKing sacrifice'],
    ['passed-pawn-6', 'The passed pawn', 'endgame', '6', 'advancedPawn promotion'],
    ['strategy', 'Strategy', 'positional', '6', 'pawnPlay strongSquare weakPawn badBishop'],
  ]],
  ['citadel-walls', 'Mobility and the opening', [
    ['mobility-6', 'Mobility', 'positional', '6', 'activity'],
    ['draw-6', 'Draw', 'endgame', '6', 'drawPieces rookEndingDraw'],
    ['opening-6', 'The opening', 'opening', '6', 'development centre castleEarly'],
  ]],
  ['citadel-hall', 'Tactics', [
    ['tactics-6', 'Tactics', 'tactic', '6', 'sacrifice deflection attraction'],
    ['pawn-ending-6', 'Pawn ending', 'endgame', '6', 'pawnEndgame'],
    ['bishop-or-knight', 'Bishop or knight?', 'positional', '6', 'minorChoice'],
  ]],
  ['castellans-tower', "King's attack and the ending", [
    ['kings-attack-6', "King's attack", 'mate', '6', 'kingsideAttack mateIn3'],
    ['advantage-ending', 'Advantage in the ending', 'positional', '6', 'kingActivity'],
    ['bishops', 'Bishops', 'positional', '6', 'badBishop'],
    ['defending-6', 'Defending', 'defence', '6', 'defensiveMove'],
    ['rook-endgame-6', 'Rook endgame', 'endgame', '6', 'rookEndingDraw rookEndingWin'],
  ]],
];

export const posts: Post[] = course.map(([key, name, lessons]) => ({
  key,
  name,
  lessons: lessons.map(([key, name, track, step, themes]) => ({
    key,
    name,
    track,
    step,
    themes: themes.split(' ').filter(Boolean),
  })),
}));
