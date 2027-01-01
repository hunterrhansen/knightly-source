import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';
import { OpeningLesson } from './opening-lesson';
import { openings } from './opening-library';

const nothing = () => {};
const petrov = openings().find((opening) => opening.id === 'petrov-black');
if (!petrov) throw new Error('The Petrov is missing.');
const meta = {
  title: 'Openings/Lesson',
  component: OpeningLesson,
  args: {
    opening: petrov,
    schedule: new Map(),
    start: 'learn',
    onExit: nothing,
    onAnalyse: nothing,
  },
  decorators: [
    (Story) => (
      <View style={{ width: '100%', height: 844 }}>
        <Story />
      </View>
    ),
  ],
} satisfies Meta<typeof OpeningLesson>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Learn: Story = {};
export const Practice: Story = { args: { start: 'practice' } };
export const Review: Story = { args: { start: 'review' } };
