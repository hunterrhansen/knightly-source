import type { GameFilters } from '../../lib/api/progress-contract';
import { Button, Card, ListItem } from '../../ui';
import { connectText, emptyText } from './games-presentation';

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
      <Card title={connectText[0]} description={connectText[1]}>
        <Button onPress={onAccounts}>Connect account</Button>
      </Card>
    );
  const [title, description] = emptyText(filtered, slips);
  return (
    <Card title={title} description={description}>
      {(filtered || slips) && (
        <ListItem label="View all games" onPress={onViewAll} />
      )}
    </Card>
  );
}
