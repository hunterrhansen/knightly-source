import type { GameSummary, GamesPage } from '../../lib/api/import-contract';
import type { GameFilters } from '../../lib/api/progress-contract';

export type GamesViewProps = {
  games: GameSummary[];
  page?: GamesPage;
  filters: GameFilters;
  search: string;
  onSearch: (value: string) => void;
  onFilters: (value: GameFilters) => void;
  onOpenGame: (id: number) => void;
  onAccounts: () => void;
  connected?: boolean;
  importMessage?: string;
  loading?: boolean;
  refreshing?: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  error?: string;
  /** The error is about the older games, so it belongs at the list's end. */
  olderError?: boolean;
  filterError?: boolean;
  onRetry: () => void;
  /** Settles when the refresh has, which ends the native pull. */
  onRefresh: () => Promise<unknown>;
  onLoadMore: () => void;
  /** The web's Back, which closes Games; native modals draw their own close. */
  onClose?: () => void;
};
