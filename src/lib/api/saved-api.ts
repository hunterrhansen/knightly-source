import { explainMove, type Searched } from '../../chess/engine-line-text';
import { getStockfish } from '../engine/stockfish';
import { createGameImport, type GameImport } from '../game-import';
import {
  type GameFacts,
  gameDetail,
  listGames,
  positionsBefore,
  type SavedMove,
} from '../saved-games';
import type { SavedRecords } from '../saved-records';
import { ApiError } from './api-error';
import type { ApiClient } from './client';
import {
  gamesSchema,
  linkedAccountSchema,
  lookupSchema,
} from './import-contract';
import {
  type EngineLines,
  engineLinesSchema,
  gameDetailSchema,
} from './review-contract';
import { createSavedPractice } from './saved-practice-api';
import { createSavedProgress } from './saved-progress-api';
import { createSavedSettings } from './saved-settings-api';

/** Lines are searched as deep as the saved analysis searched them. */
const DEPTH = 18;
const LINES_VERSION = 2;

function savedLine(move: SavedMove, position: 'before' | 'after'): Searched {
  const [line, cp, mate] =
    position === 'before'
      ? [move.best_line, move.eval_before, move.mate_before]
      : [move.reply_line, move.eval_after, move.mate_after];
  return {
    score: { cp: cp ?? null, mate: mate ?? null },
    line: line?.split(' ').filter(Boolean) ?? [],
  };
}

async function searchLine(fen: string, signal?: AbortSignal) {
  const { lines } = await getStockfish().search(
    { fen, limit: { depth: DEPTH, movetime: 5000 } },
    signal,
  );
  const found = lines[0];
  const value =
    (found?.score.value ?? 0) * (fen.split(' ')[1] === 'w' ? 1 : -1);
  const mate = found?.score.type === 'mate';
  return {
    score: { cp: mate ? null : value, mate: mate ? value : null },
    line: found?.pv ?? [],
  };
}

/** Lines worked out on request before the move, when they are still current. */
function requestedLines(data: string): EngineLines | undefined {
  try {
    const lines = JSON.parse(data) as Record<string, { v?: number }>;
    if (Object.values(lines).some((line) => line.v !== LINES_VERSION)) return;
    return engineLinesSchema.parse(lines);
  } catch {
    return;
  }
}

/** Answers the app's requests from the account's data on this device. What it
 * cannot answer yet is refused plainly, and nothing is sent anywhere. */
export function createSavedApi(
  records: SavedRecords,
  isCurrent: () => boolean,
  imports: GameImport = createGameImport(records, new AbortController().signal),
): ApiClient {
  async function answer<T>(
    work: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const guard = () => {
      if (signal?.aborted || !isCurrent())
        throw new ApiError('cancelled', 'Request cancelled.');
    };
    try {
      guard();
      const result = await work();
      guard();
      return result;
    } catch (error) {
      guard();
      if (error instanceof ApiError) throw error;
      throw new ApiError('server', 'Saved data could not be read. Try again.');
    }
  }
  async function find(id: number) {
    const library = await records.library();
    const facts: GameFacts | undefined = library.byId.get(id);
    const game = facts && (await records.game(facts.key));
    if (!facts || !game)
      throw new ApiError('validation', 'That game was not found.', 404);
    return { library, facts, game };
  }
  const unavailable = async (): Promise<never> => {
    throw new ApiError(
      'validation',
      'This isn’t available in the new version yet.',
      405,
    );
  };
  const practice = createSavedPractice(records, answer, find);
  return {
    ...practice,
    ...createSavedProgress(records, answer),
    ...createSavedSettings(records, answer, imports),
    games: (page, signal, filters = {}) =>
      answer(
        async () =>
          gamesSchema.parse(listGames(await records.library(), page, filters)),
        signal,
      ),
    game: (id, signal) =>
      answer(async () => {
        const { library, facts, game } = await find(id);
        return gameDetailSchema.parse(gameDetail(library, facts, game));
      }, signal),
    // Each move's lines are quick to read from the device when they are opened.
    gameLines: async () => new Map(),
    engineLines: (id, ply, signal) =>
      answer(async () => {
        const { game } = await find(id);
        const requested = game.lines?.find(
          (line) => line.ply === ply && line.depth === DEPTH,
        );
        const ready = requested && requestedLines(requested.data);
        if (ready) return ready;
        const move = game.moves?.[ply - 1];
        const fen = positionsBefore(game)[ply - 1];
        if (!move || !fen)
          throw new ApiError('validation', 'That move is not analyzed.', 404);
        const saved = move.best_line || move.reply_line;
        const opponent = move.is_user
          ? game.opponent || 'your opponent'
          : 'you';
        return engineLinesSchema.parse(
          await explainMove(fen, move.uci, opponent, async (at, position) =>
            saved ? savedLine(move, position) : searchLine(at, signal),
          ),
        );
      }, signal),
    onboarding: (signal) =>
      answer(async () => {
        const { accounts, games } = await records.library();
        const analysed = games.filter((game) => game.analysed).length;
        const { step } = imports.status();
        return {
          accounts,
          games: games.length,
          analysed,
          target: analysed + (await imports.waiting()).length,
          working: step !== null,
          step,
          summary: {
            blunders: 0,
            mistakes: 0,
            misses: 0,
            positions: 0,
            pattern: null,
          },
          findings: [],
        };
      }, signal),
    importStatus: async () => imports.status(),
    deleteAccount: unavailable,
    me: unavailable,
    lookup: (handle, signal, source = 'chesscom') =>
      answer(
        async () =>
          lookupSchema.parse(await imports.lookup(source, handle, signal)),
        signal,
      ),
    connect: (handle, signal, source = 'chesscom') =>
      answer(
        async () =>
          linkedAccountSchema.parse(await imports.connect(source, handle)),
        signal,
      ),
    sync: async () => ({ started: true, queued: imports.start() }),
  };
}
