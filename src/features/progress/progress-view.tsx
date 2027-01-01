import { Text, View } from 'react-native';
import type { JourneyMap } from '../../lib/api/journey-contract';
import type { DailyReview } from '../../lib/api/today-contract';
import { createStyles } from '../../theme/theme';
import { Button, Card, Page, StarShard, StatTile } from '../../ui';
import {
  type ProgressSectionsProps,
  YourGame,
  YourMemory,
} from './progress-sections';
import { RatingHero } from './rating-hero';
import { type ProgressResource, SectionState } from './section-state';

export type ProgressViewProps = ProgressSectionsProps & {
  journey: ProgressResource<JourneyMap>;
  streak?: DailyReview['streak'];
  earned?: DailyReview['earned'];
  onTheirWay?: number;
  importWorking?: boolean;
  onClose?: () => void;
};

/** Chess improvement, practice consistency and saved learning, without ranks. */
export function ProgressView({
  journey,
  streak,
  earned,
  importWorking,
  onClose,
  ...sections
}: ProgressViewProps) {
  const styles = useStyles();
  const total = streak?.nights_total ?? journey.data?.nights.total;
  const { chesscom, lichess } = earned?.sites ?? {};
  const solved =
    (earned?.puzzles ?? 0) + (chesscom?.solved ?? 0) + (lichess?.solved ?? 0);
  return (
    <Page title="Progress" onBack={onClose}>
      {importWorking && (
        <Text accessibilityLiveRegion="polite" style={styles.quiet}>
          Your games are still being analyzed. These numbers update as they
          finish.
        </Text>
      )}
      <SectionState
        resource={sections.overview}
        name="your rating"
        eyebrow="Rating"
      />
      {sections.overview.data && (
        <RatingHero
          overview={sections.overview.data}
          range={sections.range}
          onRange={sections.onRange}
        />
      )}
      {earned && (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            Points
          </Text>
          <Card>
            <View
              accessible
              accessibilityLabel={`${earned.points.toLocaleString()} points in all`}
              style={styles.points}
            >
              <StarShard size={36} />
              <Text style={styles.total}>{earned.points.toLocaleString()}</Text>
            </View>
            <View style={styles.tiles}>
              <StatTile
                value={solved.toLocaleString()}
                label={solved === 1 ? 'puzzle solved' : 'puzzles solved'}
              />
              <StatTile
                value={earned.mistakes.toLocaleString()}
                label={
                  earned.mistakes === 1 ? 'mistake fixed' : 'mistakes fixed'
                }
              />
            </View>
            <View style={styles.sites}>
              {(chesscom || lichess) && (
                <Text style={styles.quiet}>
                  {`Puzzles on Knightly: ${earned.puzzles.toLocaleString()}`}
                </Text>
              )}
              {chesscom && (
                <Text style={styles.quiet}>
                  {`Chess.com: ${chesscom.solved.toLocaleString()} · entered by you`}
                </Text>
              )}
              {lichess && (
                <Text style={styles.quiet}>
                  {`Lichess: ${lichess.solved.toLocaleString()} · counted ${lichess.on}`}
                </Text>
              )}
              <Button
                variant="secondary"
                onPress={() =>
                  sections.onOpen('/account-settings?section=connections')
                }
              >
                {chesscom || lichess
                  ? 'Update puzzle counts'
                  : 'Add Chess.com and Lichess puzzles'}
              </Button>
            </View>
          </Card>
        </View>
      )}
      {streak && (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            Practice consistency
          </Text>
          <Card>
            <View style={styles.tiles}>
              {total !== undefined && (
                <StatTile value={String(total)} label="practice days" />
              )}
              <StatTile value={String(streak.count)} label="in a row" />
              <StatTile value={String(streak.best)} label="best run" />
              <StatTile
                value={String(streak.freezes)}
                label={streak.freezes === 1 ? 'freeze' : 'freezes'}
              />
            </View>
          </Card>
        </View>
      )}
      <YourGame {...sections} />
      <YourMemory {...sections} moves={sections.moves ?? journey.data?.moves} />
    </Page>
  );
}
const useStyles = createStyles((theme) => ({
  group: { gap: theme.spacing.md },
  heading: {
    color: theme.colors.ink,
    ...theme.typography.heading,
    fontSize: 22,
    lineHeight: 28,
    paddingTop: theme.spacing.sm,
  },
  points: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  total: {
    color: theme.colors.goldText,
    ...theme.typography.heading,
    fontSize: 32,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  sites: { gap: theme.spacing.sm, marginTop: theme.spacing.md },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  quiet: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.small,
  },
}));
