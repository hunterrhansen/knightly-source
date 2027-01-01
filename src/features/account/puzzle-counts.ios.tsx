import {
  NativeSettingsActionRow,
  NativeSettingsRow,
  NativeSettingsSection,
  NativeSettingsTextFieldRow,
} from '../../ui/native-settings';
import {
  type PuzzleCountsProps,
  puzzleCountsFooter,
  savedCount,
  usePuzzleCounts,
} from './use-puzzle-counts';

export function PuzzleCounts(props: PuzzleCountsProps) {
  const counts = usePuzzleCounts(props);
  const { chesscom, lichess } = counts.sites;
  return (
    <NativeSettingsSection
      title="Puzzles solved on other sites"
      footer={puzzleCountsFooter}
    >
      <NativeSettingsRow
        label="Chess.com"
        description={
          chesscom
            ? `${savedCount(chesscom)} · Entered by you on ${chesscom.on}`
            : savedCount()
        }
      />
      <NativeSettingsTextFieldRow
        label="Puzzles solved on Chess.com"
        placeholder="Your total, such as 1,250"
        numeric
        value={counts.typed}
        onChange={counts.setTyped}
        disabled={counts.unavailable}
        onSubmit={counts.saveTyped}
      />
      <NativeSettingsActionRow
        label="Save Chess.com total"
        disabled={counts.unavailable || !counts.typed.trim()}
        onPress={counts.saveTyped}
      />
      {chesscom && (
        <NativeSettingsActionRow
          label="Remove"
          accessibilityLabel="Remove Chess.com puzzle total"
          destructive
          disabled={counts.unavailable}
          onPress={() => counts.remove('chesscom')}
        />
      )}
      <NativeSettingsRow
        label={lichess?.handle ? `Lichess · ${lichess.handle}` : 'Lichess'}
        description={
          lichess
            ? `${savedCount(lichess)} · Counted on ${lichess.on}`
            : savedCount()
        }
      />
      <NativeSettingsActionRow
        label={counts.lichessLabel}
        disabled={counts.unavailable}
        onPress={counts.countLichess}
      />
      {lichess && (
        <NativeSettingsActionRow
          label="Remove"
          accessibilityLabel="Remove Lichess puzzle total"
          destructive
          disabled={counts.unavailable}
          onPress={() => counts.remove('lichess')}
        />
      )}
      {!!counts.message && (
        <NativeSettingsRow
          label="Could not finish"
          description={counts.message}
        />
      )}
    </NativeSettingsSection>
  );
}
