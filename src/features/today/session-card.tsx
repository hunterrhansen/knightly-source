import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { tablet } from '../../theme/tablet';
import { createStyles, useTheme } from '../../theme/theme';
import { Button, Check, KnightlyGlyph, PositionThumbnail } from '../../ui';
import type { DailySession, Preview, SessionStep } from './daily-session';
import { type DayDetail, dayHeading, daySummary } from './day-log';

const BOARD_MAX = 480;
const MARKER = tablet ? 36 : 28;
/** Fewer ranks than this say nothing about a position, so none are shown. */
const MIN_RANKS = 2;
/** Shorter than this at the chosen text size, the finished day tightens: an
 * iPhone SE, or a larger phone with text two steps up. */
const SHORT = 740;

/** Today's practice: the position it starts from, its steps and one button. In
 * one column the board shows as many whole ranks as there is room for, and the
 * steps share what is left over, so the card ends where the screen does. */
export function SessionCard({
  session,
  wide,
  urgent,
  onOpen,
}: {
  session: DailySession;
  /** Room for the whole board beside the list. */
  wide: boolean;
  /** The streak ends today unless practice starts. */
  urgent: boolean;
  onOpen: (step: SessionStep) => void;
}) {
  const styles = useStyles();
  const { active, steps, started, minutes } = session;
  const [spare, setSpare] = useState(0);
  const preview =
    active?.preview ?? steps.find((step) => step.preview)?.preview;
  return (
    <View style={wide ? styles.split : [styles.card, preview && styles.fill]}>
      {preview &&
        (wide ? (
          <Board preview={preview} />
        ) : (
          <CroppedBoard preview={preview} onSpare={setSpare} />
        ))}
      <View style={wide ? styles.side : [styles.body, { marginTop: -spare }]}>
        <View style={styles.heading}>
          <Text
            accessibilityRole="header"
            style={[styles.title, wide && styles.wideTitle]}
          >
            Today’s practice
          </Text>
          <Text style={styles.quiet}>
            {minutes} min{started ? ' left' : ''}
          </Text>
        </View>
        <View>
          {steps.map((step, index) => (
            <Step
              key={step.key}
              step={step}
              number={index + 1}
              active={step === active}
              extra={wide ? 0 : spare / steps.length}
              onOpen={onOpen}
            />
          ))}
        </View>
        {urgent && (
          <Text style={styles.quiet}>
            Practice today to extend your streak.
          </Text>
        )}
        {active && (
          <Button
            variant={urgent ? 'gold' : 'primary'}
            onPress={() => onOpen(active)}
          >
            {started ? 'Continue' : 'Start'}
          </Button>
        )}
      </View>
    </View>
  );
}

function Board({ preview }: { preview: Preview }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  // Whole pixels per square, so no seams show between them.
  const size = Math.ceil(width / 8) * 8;
  return (
    <View
      style={styles.wholeBoard}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {size > 0 && (
        <PositionThumbnail fen={preview.fen} from={preview.side} size={size} />
      )}
    </View>
  );
}

/** The ranks that fit the height left over by the rest of the card. */
function CroppedBoard({
  preview,
  onSpare,
}: {
  preview: Preview;
  /** The height left under the last whole rank. */
  onSpare: (height: number) => void;
}) {
  const styles = useStyles();
  const [box, setBox] = useState({ size: 0, height: 0 });
  return (
    <View
      style={styles.boardRoom}
      onLayout={({ nativeEvent: { layout } }) => {
        // Whole pixels per square, so no seams show between them.
        const square = Math.ceil(layout.width / 8);
        const fits = Math.min(8, Math.floor(layout.height / square));
        const height = fits < MIN_RANKS ? 0 : fits * square;
        setBox({ size: square * 8, height });
        onSpare(Math.floor(layout.height - height));
      }}
    >
      {box.height > 0 && (
        <View style={[styles.ranks, { height: box.height }]}>
          <PositionThumbnail
            fen={preview.fen}
            from={preview.side}
            size={box.size}
          />
        </View>
      )}
    </View>
  );
}

function Step({
  step,
  number,
  active,
  extra,
  onOpen,
}: {
  step: SessionStep;
  number: number;
  active: boolean;
  /** Height beyond the step's own. */
  extra: number;
  onOpen: (step: SessionStep) => void;
}) {
  const styles = useStyles();
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);
  const minutes = step.minutes ? `${Math.ceil(step.minutes)} min` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        step.title,
        step.detail,
        step.done ? 'Done' : minutes,
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityState={{ disabled: !step.action }}
      disabled={!step.action}
      onPress={() => onOpen(step)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.step,
        { paddingVertical: theme.spacing.sm + extra / 2 },
        pressed && styles.pressed,
        focused && styles.focused,
      ]}
    >
      <View
        style={[
          styles.marker,
          active && styles.activeMarker,
          step.done && styles.doneMarker,
        ]}
      >
        {step.done ? (
          <Check size={18} color={theme.colors.onBrand} />
        ) : (
          <Text style={[styles.number, active && styles.activeNumber]}>
            {number}
          </Text>
        )}
      </View>
      <View style={styles.words}>
        <Text style={[styles.name, step.done && styles.doneName]}>
          {step.title}
        </Text>
        <Text
          style={[
            styles.detail,
            step.optional && step.action && styles.invitation,
          ]}
        >
          {step.detail}
        </Text>
      </View>
      {!!minutes && <Text style={styles.detail}>{minutes}</Text>}
    </Pressable>
  );
}

/** A day other than today, to read: what it held, or what is planned so far.
 * Nothing opens from it, so an old day is never filled in afterwards. */
export function DayCard({
  detail,
  today,
}: {
  detail: DayDetail;
  today: string;
}) {
  const styles = useStyles();
  const { theme } = useTheme();
  const { line, rows } = daySummary(detail, today);
  return (
    <View style={[styles.card, styles.body]}>
      <View style={styles.dayHeading}>
        <Text accessibilityRole="header" style={styles.title}>
          {dayHeading(detail.log.date)}
        </Text>
        <Text style={styles.quiet}>{line}</Text>
      </View>
      <View>
        {rows.map(({ key, title, detail, done, side }) => (
          <View
            key={key}
            accessible
            accessibilityLabel={[title, detail, done ? 'Done' : side]
              .filter(Boolean)
              .join('. ')}
            style={styles.step}
          >
            {key === 'played' ? (
              <KnightlyGlyph name="games" size={MARKER} />
            ) : (
              <View style={[styles.marker, done && styles.doneMarker]}>
                {done && <Check size={18} color={theme.colors.onBrand} />}
              </View>
            )}
            <View style={styles.words}>
              <Text style={styles.name}>{title}</Text>
              <Text style={styles.detail}>{detail}</Text>
            </View>
            {!!side && <Text style={styles.detail}>{side}</Text>}
          </View>
        ))}
      </View>
    </View>
  );
}

/** The day is finished: how it went, and when each answer comes back. */
export function SessionDone({
  session,
  streak,
}: {
  session: DailySession;
  streak?: { count: number; safe_today: boolean };
}) {
  const styles = useStyles();
  const { height, fontScale } = useWindowDimensions();
  const short = height / fontScale < SHORT;
  const { score, returning } = session;
  const lines = [
    score &&
      `${score.right} of ${score.total} ${score.total === 1 ? 'position' : 'positions'} right.`,
    streak?.safe_today &&
      streak.count > 1 &&
      `You kept your ${streak.count}-day streak.`,
  ].filter(Boolean);
  return (
    <>
      <View style={styles.finish}>
        <Text
          accessibilityRole="header"
          style={[styles.finishTitle, short && styles.shortTitle]}
        >
          Done for today
        </Text>
        <Text style={styles.finishText}>
          {lines.join(' ') || 'Your next reviews are scheduled.'}
        </Text>
      </View>
      {returning.length > 0 && (
        <View style={[styles.card, styles.returning]}>
          <Text accessibilityRole="header" style={styles.returningTitle}>
            When you’ll see these again
          </Text>
          {returning.map(({ when, what }) => (
            <View
              key={`${when} ${what}`}
              style={[styles.return, short && styles.shortReturn]}
            >
              <Text style={[styles.name, styles.when]}>{when}</Text>
              <Text style={styles.what}>{what}</Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const useStyles = createStyles((theme) => {
  const text = (size: number, lineHeight: number) => ({
    ...theme.typography.body,
    fontSize: size,
    lineHeight,
    color: theme.colors.inkMuted,
  });
  const heading = (size: number, lineHeight: number) => ({
    ...theme.typography.heading,
    fontSize: size,
    lineHeight,
    color: theme.colors.ink,
  });
  return {
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.panel,
      boxShadow: theme.cardShadow,
      overflow: 'hidden',
    },
    body: tablet
      ? { paddingHorizontal: 28, paddingVertical: 24, gap: 16 }
      : { padding: 20, gap: 12 },
    split: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xxl,
    },
    side: { flex: 1, minWidth: 0, gap: 20 },
    fill: { flexGrow: 1 },
    boardRoom: { flexGrow: 1, flexBasis: 0 },
    // Out of the flow: the board fits the room, and never makes it.
    ranks: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      overflow: 'hidden',
    },
    wholeBoard: {
      flex: 1,
      minWidth: 0,
      maxWidth: BOARD_MAX,
      aspectRatio: 1,
      borderRadius: theme.radius.inset,
      overflow: 'hidden',
    },
    dayHeading: { gap: 4 },
    heading: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      columnGap: theme.spacing.md,
    },
    title: tablet ? heading(32, 40) : heading(24, 30),
    wideTitle: { fontSize: 32, lineHeight: 40 },
    quiet: tablet ? text(17, 24) : text(15, 20),
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: tablet ? 72 : 60,
      paddingVertical: theme.spacing.sm,
      borderRadius: theme.radius.inset,
      borderWidth: 2,
      borderColor: 'transparent',
      // The focus ring sits outside the text column.
      marginHorizontal: -6,
      paddingHorizontal: 4,
    },
    pressed: { backgroundColor: theme.colors.surfaceMuted },
    focused: { borderColor: theme.colors.focus },
    marker: {
      width: MARKER,
      height: MARKER,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: theme.colors.inkMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activeMarker: { borderColor: theme.colors.brand },
    doneMarker: {
      borderColor: theme.colors.brand,
      backgroundColor: theme.colors.brand,
    },
    number: {
      ...theme.typography.bold,
      fontSize: tablet ? 18 : 14,
      color: theme.colors.inkMuted,
    },
    activeNumber: { color: theme.colors.brandText },
    words: { flex: 1, minWidth: 0 },
    name: {
      ...theme.typography.bold,
      fontSize: tablet ? 20 : 16,
      lineHeight: tablet ? 27 : 22,
      color: theme.colors.ink,
    },
    doneName: { color: theme.colors.inkMuted },
    detail: tablet ? text(17, 24) : text(14, 19),
    invitation: { color: theme.colors.brandText },
    finish: { gap: 6, paddingHorizontal: 4 },
    finishTitle: heading(36, 42),
    shortTitle: { fontSize: 28, lineHeight: 34 },
    finishText: text(17, 24),
    returning: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
    returningTitle: { ...heading(20, 26), marginBottom: 12 },
    return: {
      flexDirection: 'row',
      gap: theme.spacing.md,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderColor: theme.colors.line,
    },
    shortReturn: { paddingVertical: 8 },
    when: { width: tablet ? 128 : 92 },
    what: { ...text(16, 22), flex: 1 },
  };
});
