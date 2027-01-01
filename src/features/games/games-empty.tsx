import type { GameFilters } from '../../lib/api/progress-contract';
import { Button, Card, ListItem } from '../../ui';

/** What the list says when it has no games, and the way out of it. */
export function GamesEmpty({
  connected,
  filtered,
  slips,
  onAccounts,
  onViewAll,
}: {
  connected?: boolean;
  /** A search or a filter is on. */
  filtered: boolean;
  slips: GameFilters['slips'];
  onAccounts: () => void;
  onViewAll: () => void;
}) {
  if (connected === false && !filtered)
    return (
      <Card
        title="Bring your games to Knightly"
        description="Connect Chess.com or Lichess to start learning from your games."
      >
        <Button onPress={onAccounts}>Connect account</Button>
      </Card>
    );
  const [title, description] = filtered
    ? ['No games match', 'Try another search or clear your filters.']
    : slips === 'slipped'
      ? [
          'Nothing slipped past you',
          'No analysed game here has a move that slipped past you.',
        ]
      : slips === 'clean'
        ? [
            'No clean games yet',
            'Analysed games where nothing slipped past you land here.',
          ]
        : [
            'No games here yet',
            'Imported games will appear here as they arrive.',
          ];
  return (
    <Card title={title} description={description}>
      {(filtered || slips) && (
        <ListItem label="View all games" onPress={onViewAll} />
      )}
    </Card>
  );
}
