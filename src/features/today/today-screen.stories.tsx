import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';
import { DayCard } from './session-card';
import { StreakPopover } from './streak-popover';
import {
  sampleDay,
  sampleSession,
  sampleStreak,
  todaySamples,
} from './today-samples';
import { TodayScreen } from './today-screen';

const frame =
  (width: number | '100%', height = 820) =>
  (Story: () => unknown) => (
    <View style={{ height, width }}>{Story() as React.ReactElement}</View>
  );
const meta = {
  title: 'Today/Daily session',
  component: TodayScreen,
  decorators: [frame('100%')],
} satisfies Meta<typeof TodayScreen>;
export default meta;
type Story = StoryObj<typeof meta>;
const actions = { open: () => {}, connectGames: () => {}, retry: () => {} };
const now = new Date(2026, 9, 14, 12);
const story = (
  name: keyof typeof todaySamples,
  session: keyof typeof sampleSession = 'ready',
): Story => ({
  args: {
    state: todaySamples[name],
    actions,
    now,
    dayCard: (date, today) => (
      <DayCard detail={sampleDay(date, today)} today={today} />
    ),
    ...sampleSession[session],
  },
});

export const Ready = story('Ready');
export const LessonStarted = story('Returning');
/** The lesson answered: Continue goes on to openings. */
export const Halfway = story('Done');
export const AtRisk = story('At risk');
export const Done = story('Done', 'done');
export const AllDone = story('All done', 'done');
export const New = story('New');
export const Analyzing = story('Analyzing');
export const Rest = story('Rest');
export const Loading = story('Loading');
export const LoadError = story('Error');
export const Unavailable: Story = {
  args: { ...Ready.args, notice: 'That feature is not available yet' },
} as Story;
export const StreakPopoverOpen: Story = {
  ...Ready,
  render: (args) => (
    <>
      <TodayScreen {...args} />
      <StreakPopover
        streak={sampleStreak}
        anchor={{ x: 16, y: 54, width: 72, height: 40 }}
        onClose={() => {}}
      />
    </>
  ),
};
export const Narrow: Story = { ...Ready, decorators: [frame(320)] };
