import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { PageEntrance } from './page-entrance';

test('a list item whose key equals a later block position leaves with its list', async () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  const list = (
    <PageEntrance>
      {[1, 2].map((id) => (
        <Text key={id}>{`Item ${id}`}</Text>
      ))}
      <Text>Form</Text>
    </PageEntrance>
  );
  const view = await render(list);
  expect(screen.getByText('Item 2')).toBeTruthy();
  expect(screen.getByText('Form')).toBeTruthy();
  await view.rerender(
    <PageEntrance>
      <Text key="lesson">Lesson</Text>
    </PageEntrance>,
  );
  expect(screen.getByText('Lesson')).toBeTruthy();
  expect(screen.queryByText('Item 2')).toBeNull();
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});
