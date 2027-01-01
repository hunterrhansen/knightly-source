import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AnalysisStart } from '../../lib/analysis-start';
import type { EngineLine } from '../../lib/engine/stockfish';
import { PreferencesProvider } from '../../theme/preferences';
import { AnalysisLayout } from './analysis-screen';
import { AnalysisSession } from './analysis-session';

type Search = {
  multipv?: number;
  signal?: AbortSignal;
  finish: (lines: EngineLine[]) => void;
};
const mockSearches: Search[] = [];
jest.mock('../../lib/engine/stockfish', () => ({
  getStockfish: () => ({
    search: (request: { multipv?: number }, signal?: AbortSignal) =>
      new Promise((resolve, reject) => {
        signal?.addEventListener('abort', () =>
          reject(
            Object.assign(new Error('superseded'), { name: 'AbortError' }),
          ),
        );
        mockSearches.push({
          multipv: request.multipv,
          signal,
          finish: (lines) => resolve({ bestmove: null, lines }),
        });
      }),
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  router: { navigate: jest.fn() },
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const start: AnalysisStart = {
  key: 'game:7',
  san: ['e4', 'e5', 'Nf3'],
  ply: 2,
  color: 'white',
};
const line = (multipv: number, uci: string, cp: number): EngineLine => ({
  multipv,
  depth: 16,
  score: { type: 'cp', value: cp },
  pv: [uci, 'b8c6'],
});
async function open(from = start) {
  mockSearches.length = 0;
  const session = new AnalysisSession(from);
  const view = render(
    <PreferencesProvider>
      <AnalysisLayout session={session} onExit={() => {}} />
    </PreferencesProvider>,
  );
  await act(async () => {});
  return { session, view };
}
const aborted = () => mockSearches.map((s) => !!s.signal?.aborted);

test('the engine searches three lines, and moving on drops the old search', async () => {
  const { session } = await open();
  expect(mockSearches.map((s) => s.multipv)).toEqual([3]);
  act(() => session.step(1));
  expect(aborted()).toEqual([true, false]);
  await act(async () => {
    mockSearches[0]?.finish([line(1, 'g1f3', 900)]);
    mockSearches[1]?.finish([line(1, 'b8c6', -20)]);
  });
  // Black to move and 0.20 worse: White is ahead by 0.20.
  expect(screen.getByLabelText('Evaluation +0.20')).toBeTruthy();
  expect(screen.getByText('Depth 16')).toBeTruthy();
});

test('switching the engine off stops it; leaving the screen stops it too', async () => {
  const { view } = await open();
  const toggle = screen.getByLabelText('Engine');
  await act(async () => fireEvent(toggle, 'valueChange', false));
  expect(aborted()).toEqual([true]);
  expect(screen.getByText('Engine is off')).toBeTruthy();
  await act(async () => fireEvent(toggle, 'valueChange', true));
  expect(aborted()).toEqual([true, false]);
  view.unmount();
  expect(aborted()).toEqual([true, true]);
});

test('the engine never searches an unsolved find until it is shown', async () => {
  const { session } = await open({
    ...start,
    finds: { unsolved: () => [3], seen: () => true },
  });
  expect(mockSearches).toHaveLength(0);
  expect(screen.getByText('Engine hidden')).toBeTruthy();
  await act(async () => session.reveal());
  expect(mockSearches).toHaveLength(1);
});
