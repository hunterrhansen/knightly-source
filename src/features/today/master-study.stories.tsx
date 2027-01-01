import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';
import { MasterStudyScreen } from './master-study-screen';

const nothing = () => {};
const saved = (resume: number) => ({
  resume,
  record: nothing,
  finish: {
    label: 'Back to today’s practice',
    short: 'Done',
    onPress: nothing,
  },
  exit: nothing,
});
const meta = {
  title: 'Today/Master study',
  component: MasterStudyScreen,
  args: { saved: saved(0), onAnalyse: nothing },
  decorators: [
    (Story) => (
      <View style={{ width: '100%', height: 844 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof MasterStudyScreen>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Start: Story = {};
export const Partway: Story = { args: { saved: saved(21) } };
export const Finished: Story = { args: { saved: saved(1000) } };
