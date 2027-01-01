import { Text, View } from 'react-native';
import { createStyles } from '../../theme/theme';
import {
  Button,
  SettingsActionRow,
  SettingsRow,
  SettingsSection,
  TextField,
} from '../../ui';
import {
  type PuzzleCountsProps,
  puzzleCountsFooter,
  savedCount,
  usePuzzleCounts,
} from './use-puzzle-counts';

export function PuzzleCounts(props: PuzzleCountsProps) {
  const styles = useStyles();
  const counts = usePuzzleCounts(props);
  const { chesscom, lichess } = counts.sites;
  return (
    <SettingsSection
      title="Puzzles solved on other sites"
      padded={false}
      footer={puzzleCountsFooter}
    >
      <SettingsRow
        label="Chess.com"
        description={
          chesscom
            ? `${savedCount(chesscom)} · Entered by you on ${chesscom.on}`
            : savedCount()
        }
      />
      <SettingsRow label="Enter your Chess.com total">
        <View style={styles.form}>
          <TextField
            label="Puzzles solved on Chess.com"
            accessibilityLabel="Puzzles solved on Chess.com"
            placeholder="Such as 1,250"
            inputMode="numeric"
            value={counts.typed}
            onChangeText={counts.setTyped}
            onSubmitEditing={counts.saveTyped}
            editable={!counts.unavailable}
          />
          <Button
            variant="secondary"
            disabled={counts.unavailable || !counts.typed.trim()}
            onPress={counts.saveTyped}
          >
            Save Chess.com total
          </Button>
        </View>
      </SettingsRow>
      {chesscom && (
        <SettingsActionRow
          label="Remove"
          accessibilityLabel="Remove Chess.com puzzle total"
          destructive
          disabled={counts.unavailable}
          onPress={() => counts.remove('chesscom')}
        />
      )}
      <SettingsRow
        label={lichess?.handle ? `Lichess · ${lichess.handle}` : 'Lichess'}
        description={
          lichess
            ? `${savedCount(lichess)} · Counted on ${lichess.on}`
            : savedCount()
        }
      />
      <SettingsActionRow
        label={counts.lichessLabel}
        disabled={counts.unavailable}
        onPress={counts.countLichess}
      />
      {lichess && (
        <SettingsActionRow
          label="Remove"
          accessibilityLabel="Remove Lichess puzzle total"
          destructive
          disabled={counts.unavailable}
          onPress={() => counts.remove('lichess')}
        />
      )}
      {!!counts.message && (
        <Text accessibilityRole="alert" style={styles.error}>
          {counts.message}
        </Text>
      )}
    </SettingsSection>
  );
}
const useStyles = createStyles((theme) => ({
  form: { gap: 12, paddingTop: 12 },
  error: {
    fontFamily: theme.typography.body,
    fontSize: 14,
    padding: 16,
    color: theme.colors.dangerText,
  },
}));
