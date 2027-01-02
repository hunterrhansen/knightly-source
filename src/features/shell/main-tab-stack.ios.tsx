import { Stack, useRouter } from 'expo-router';
import { useNavigationHeaderOptions } from '../../ui';
import { TodayStreakBadge } from '../today/today-api';
/**
 * A tab's stack; Today may show the streak beside its native title.
 * `preview` opens the Account preview instead.
 */
export function MainTabStack({
  brand = false,
  preview = false,
  account = true,
}: {
  brand?: boolean;
  preview?: boolean;
  /** The account button at the right; Games keeps its bar for searching. */
  account?: boolean;
}) {
  const options = useNavigationHeaderOptions();
  const router = useRouter();
  const openAccount = () =>
    router.push(preview ? '/account-preview' : '/account');
  return (
    <>
      <Stack screenOptions={options}>
        <Stack.Screen name="index">
          {brand && !preview && (
            <Stack.Toolbar placement="left">
              <Stack.Toolbar.View hidesSharedBackground>
                <TodayStreakBadge />
              </Stack.Toolbar.View>
            </Stack.Toolbar>
          )}
          {account && (
            <Stack.Toolbar placement="right">
              <Stack.Toolbar.Button
                icon="person.fill"
                accessibilityLabel="Account & settings"
                onPress={openAccount}
              />
            </Stack.Toolbar>
          )}
        </Stack.Screen>
      </Stack>
    </>
  );
}
