import { StyleSheet as NativeStyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { GradeBadge, type MoveGrade } from '../../chess/board';
import { createStyles } from '../../theme/theme';
import { tokens } from '../../theme/tokens';
import { useTextBlock } from '../../theme/use-text-block';
import type { KnightMood } from './knight-mascot';

/** A character-free instruction panel: move grade, evaluation and explanation.
 * Fixed line slots preserve board geometry across prompts and feedback. */
export function CoachBubble({
  title,
  grade,
  evalText,
  body,
  tag,
  lines,
}: {
  title: string;
  /** The knight's mood (thinking while a lesson loads). */
  mood?: KnightMood;
  /** A short label leading the body, such as what kind of mistake it was. */
  tag?: string;
  grade?: MoveGrade;
  evalText?: string;
  body?: string;
  /** Body lines to reserve. With it the bubble keeps one height, so a board
   * below never moves: the title takes one line and the body is clamped. */
  lines?: number;
}) {
  const styles = useStyles();
  const text = useTextBlock();
  const fixed = lines !== undefined;
  const titleSize = 18;
  const bodySize = 15;
  return (
    <View style={styles.row}>
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.bubble,
          fixed && {
            height:
              text.height(titleSize, 1) + text.height(bodySize, lines) + 20,
          },
        ]}
      >
        {/* New words fade in, so a verdict replaces the prompt softly. */}
        <Animated.View
          key={`${title}\n${tag ?? ''}\n${body ?? ''}`}
          entering={wordsIn}
          style={motion.words}
        >
          <View style={styles.header}>
            {grade && <GradeBadge grade={grade} size={22} />}
            <Text
              style={[
                styles.title,
                fixed && { lineHeight: text.lineHeight(titleSize) },
              ]}
              numberOfLines={fixed ? 1 : 2}
            >
              {title}
            </Text>
            {!!evalText && <Text style={styles.eval}>{evalText}</Text>}
          </View>
          {!!(body || tag) && (
            <Text
              style={[
                styles.body,
                fixed && { lineHeight: text.lineHeight(bodySize) },
              ]}
              numberOfLines={lines}
            >
              {!!tag && (
                <Text style={styles.tag}>
                  {tag}
                  {body ? '. ' : ''}
                </Text>
              )}
              {body}
            </Text>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

const wordsIn = FadeIn.duration(tokens.motion.move);
// Theme-independent styles for the animated words.
const motion = NativeStyleSheet.create({
  words: { gap: 2 },
});

const useStyles = createStyles((theme) => ({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    alignItems: 'flex-start',
  },
  bubble: {
    flex: 1,
    gap: 2,
    borderRadius: theme.radius.control,
    backgroundColor: theme.colors.surface,
    boxShadow: theme.cardShadow,
    paddingHorizontal: theme.spacing.md + 2,
    paddingVertical: theme.spacing.sm + 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs + 2,
  },
  title: {
    flex: 1,
    color: theme.colors.ink,
    ...theme.typography.bold,
    fontSize: theme.typography.size.body + 2,
  },
  tag: { ...theme.typography.bold },
  eval: {
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    color: theme.colors.ink,
    ...theme.typography.bold,
    fontSize: theme.typography.size.small,
    fontVariant: ['tabular-nums'],
  },
  body: {
    color: theme.colors.inkMuted,
    ...theme.typography.body,
    fontSize: theme.typography.size.body - 1,
    lineHeight: 21,
  },
}));
