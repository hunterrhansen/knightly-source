import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { DailyReview } from '../../lib/api/today-contract';
import { Button, todayOf } from '../../ui';
import { useSelectedDay } from './selected-day';
import { StreakPill } from './streak-pill';
import { type PopoverAnchor, StreakPopover } from './streak-popover';
import { LiveStreakHistory } from './today-streak-calendar';
import { useDailyReview } from './use-daily-review';

/** The streak pill, which opens the streak as a popover under it: the page
 * stays put behind it. */
export function StreakButton({
  streak,
  plain,
}: {
  streak: DailyReview['streak'];
  /** In the native header's glass, without a shape of its own. */
  plain?: boolean;
}) {
  const pill = useRef<View>(null);
  const [anchor, setAnchor] = useState<PopoverAnchor | null>(null);
  const open = () =>
    pill.current?.measureInWindow((x, y, width, height) =>
      setAnchor({ x, y, width, height }),
    );
  return (
    // One view, so a header toolbar item hosts the pill and the popover together.
    <View ref={pill} collapsable={false}>
      <StreakPill streak={streak} plain={plain} onPress={open} />
      {anchor && (
        <StreakPopover
          streak={streak}
          anchor={anchor}
          onClose={() => setAnchor(null)}
        />
      )}
    </View>
  );
}

/** The streak for the native Today header; nothing until the review has loaded.
 * On another day, the way back to today takes its place. */
export function TodayStreakBadge() {
  const streak = useDailyReview().data?.streak;
  const today = streak ? todayOf(streak.week) : '';
  const { date, select } = useSelectedDay(today);
  if (date !== today)
    return (
      <Button variant="text" onPress={() => select(today)}>
        Today
      </Button>
    );
  return streak ? (
    <LiveStreakHistory>
      <StreakButton streak={streak} plain={Platform.OS === 'ios'} />
    </LiveStreakHistory>
  ) : null;
}
