import { render } from '@testing-library/react-native';
import { addLine, gameTree } from '../../chess/line-tree';
import { MoveStepper, MoveTable } from './move-list';

const fen = 'r4r1k/6pp/8/6N1/2Q5/8/6PP/6K1 w - - 1 16';
const puzzle = { san: ['Nf7+'], start_fen: fen, analysed: false, plies: [] };
const nothing = () => {};

test('a line played after the last move is listed, numbered from the position', () => {
  const tree = addLine(
    gameTree(fen, ['Nf7+']),
    ['g5f7'],
    ['h8g8'],
    'user',
  )?.tree;
  const lines = { tree, onOpen: nothing, onDelete: nothing };
  for (const List of [MoveStepper, MoveTable]) {
    const view = render(
      <List game={puzzle} current={1} onSelect={nothing} lines={lines} />,
    );
    expect(view.getByLabelText('16. Nf7+')).toBeTruthy();
    expect(view.getByLabelText('Side line, 16… Kg8')).toBeTruthy();
    view.unmount();
  }
});
