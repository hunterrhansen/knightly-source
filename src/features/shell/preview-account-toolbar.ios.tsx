import { Stack } from 'expo-router';
/** Preview the production native account button without an authenticated account. */
export function PreviewAccountToolbar({
  onOpenAccount,
}: {
  onOpenAccount: () => void;
}) {
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon="person.fill"
        accessibilityLabel="Account & settings"
        onPress={onOpenAccount}
      />
    </Stack.Toolbar>
  );
}
