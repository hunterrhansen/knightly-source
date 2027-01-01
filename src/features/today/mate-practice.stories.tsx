import type { Meta, StoryObj } from '@storybook/react-native';
import { type ComponentProps, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { MatePractice } from './mate-practice';

const nothing = () => {};
/** Counts in memory in place of the saved day. */
function Sample({ start = 0 }: { start?: number }) {
  const [totals, set] = useState({ seconds: start, solved: 4 });
  const [record] = useState(
    () => (change: { seconds?: number; solved?: number }) =>
      set((old) => ({
        seconds: old.seconds + (change.seconds ?? 0),
        solved: old.solved + (change.solved ?? 0),
      })),
  );
  const progress: ComponentProps<typeof MatePractice>['progress'] = {
    ...totals,
    ply: 0,
    ready: true,
    canSync: false,
    status: '',
    record,
    sync: async () => {},
  };
  return (
    <MatePractice
      day="2026-10-16"
      progress={progress}
      exit={nothing}
      onAnalyse={nothing}
    />
  );
}
const meta = {
  title: 'Today/Mate in one',
  component: Sample,
  decorators: [
    (Story) => {
      const { height } = useWindowDimensions();
      return (
        <View style={{ width: '100%', height }}>
          <Story />
        </View>
      );
    },
  ],
} satisfies Meta<typeof Sample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Start: Story = {};
export const LastMinute: Story = { args: { start: 895 } };
