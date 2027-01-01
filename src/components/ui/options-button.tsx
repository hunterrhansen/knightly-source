import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { columnMax } from '../../theme/tablet';
import { createStyles, useTheme } from '../../theme/theme';
import { ActionButton } from './action-bar';
import { ActionIcon, type ActionIconName } from './action-icon';
import { ListItem } from './list-item';
import { BackdropFade, SheetRise } from './screen-motion';

type Option = {
  icon: ActionIconName;
  label: string;
  /** When the label needs more words to be clear when spoken. */
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress: () => void;
};

/** The lesson bar's Options: what is used now and then, in a sheet, so the
 * bar keeps its room for the moves. Choosing one closes the sheet. */
export function OptionsButton({ options }: { options: readonly Option[] }) {
  const styles = useStyles();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <ActionButton icon="more" label="Options" onPress={() => setOpen(true)} />
      {open && (
        <Modal transparent visible animationType="none" onRequestClose={close}>
          <View style={styles.root}>
            <BackdropFade style={styles.dim} />
            <Pressable
              accessibilityLabel="Close options"
              style={styles.root}
              onPress={close}
            />
            <SheetRise>
              <View
                role="dialog"
                aria-modal
                aria-label="Options"
                accessibilityViewIsModal
                style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}
              >
                <View style={styles.rows}>
                  {options.map((option) => (
                    <ListItem
                      key={option.label}
                      label={option.label}
                      accessibilityLabel={option.accessibilityLabel}
                      disabled={option.disabled}
                      leading={
                        <ActionIcon
                          name={option.icon}
                          color={theme.colors.ink}
                        />
                      }
                      onPress={() => {
                        close();
                        option.onPress();
                      }}
                    />
                  ))}
                </View>
              </View>
            </SheetRise>
          </View>
        </Modal>
      )}
    </>
  );
}

const useStyles = createStyles((theme) => ({
  root: { flex: 1 },
  dim: { backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  sheet: {
    backgroundColor: theme.colors.raised,
    borderTopLeftRadius: theme.radius.panel,
    borderTopRightRadius: theme.radius.panel,
    paddingTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
  },
  rows: { width: '100%', maxWidth: columnMax(640), alignSelf: 'center' },
}));
