import type { Meta, StoryObj } from '@storybook/react-native';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import type { AnalysisStart } from '../../lib/analysis-start';
import { AnalysisLayout } from './analysis-screen';
import { AnalysisSession } from './analysis-session';

const san =
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Bd3 O-O Be3 Nbd7 Nf3 e5 d5 c6 O-O cxd5 cxd5 Nc5 Bxc5 dxc5 Re1 Qb6 Qb3 Bg4 Qxb6 axb6 Be2 Rfd8 h3 Bd7'.split(
    ' ',
  );
const game: AnalysisStart = {
  key: 'game:1',
  san,
  ply: 26,
  color: 'black',
  game: {
    id: 1,
    white: 'Opponent',
    black: 'Player',
    color: 'black',
    analysed: false,
    start_fen: null,
    san,
    reviewed_at: null,
    review_marks: [],
    accuracy: null,
    deck_plies: [],
    plies: [],
  },
};

/** The analysis board with the browser's real engine; nothing is saved. */
function AnalysisPreview({
  start,
  width = '100%',
}: {
  start: AnalysisStart;
  width?: number | '100%';
}) {
  const [session] = useState(() => new AnalysisSession(start));
  const { height } = useWindowDimensions();
  return (
    <View style={{ width, height: width === '100%' ? height : 844 }}>
      <AnalysisLayout session={session} onExit={() => {}} />
    </View>
  );
}
const meta = {
  title: 'Analysis/Analysis board',
  component: AnalysisPreview,
  args: { start: game },
} satisfies Meta<typeof AnalysisPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Game: Story = {};
export const Narrow: Story = { args: { width: 390 } };
/** An answered puzzle: its solution is the main line. */
export const Puzzle: Story = {
  args: {
    width: 390,
    start: {
      key: 'puzzle:1',
      startFen: 'r4r1k/6pp/8/6N1/2Q5/8/6PP/6K1 w - - 1 16',
      san: ['Nf7+', 'Kg8', 'Nh6+', 'Kh8', 'Qg8+', 'Rxg8', 'Nf7#'],
      ply: 0,
      color: 'white',
    },
  },
};
/** A review find still to answer: the engine waits behind Show it. */
export const UnsolvedFind: Story = {
  args: {
    width: 390,
    start: { ...game, finds: { unsolved: () => [27], seen: () => true } },
  },
};
