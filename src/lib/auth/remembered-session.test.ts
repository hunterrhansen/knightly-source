import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { type Remembered, useRememberedSession } from './remembered-session';

const session = { userId: 'a', sessionId: 's' };
const launch = (loaded: boolean, live: Remembered | null) =>
  renderHook(() => useRememberedSession(true, 'pk', loaded, live));
/** A launch where sign-in never answers, after the wait for it is over. */
async function offlineLaunch() {
  jest.useFakeTimers();
  const { result, unmount } = launch(false, null);
  expect(result.current).toBeNull();
  await act(() => jest.advanceTimersByTimeAsync(10_000));
  const opened = result.current;
  unmount();
  jest.useRealTimers();
  return opened;
}

test('the last account opens when sign-in is unreachable, until it signs out', async () => {
  expect(await offlineLaunch()).toBeNull();
  launch(true, session).unmount();
  await waitFor(async () =>
    expect(await AsyncStorage.getAllKeys()).toHaveLength(1),
  );
  expect(await offlineLaunch()).toEqual(session);
  launch(true, null).unmount();
  await waitFor(async () =>
    expect(await AsyncStorage.getAllKeys()).toHaveLength(0),
  );
  expect(await offlineLaunch()).toBeNull();
});
