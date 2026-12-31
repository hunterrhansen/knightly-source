import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../components/ui/button';
import { createStyles } from '../../theme/theme';

export function ControllerHelp({ onStart }: { onStart: () => void }) {
  const [connected, setConnected] = useState(false);
  const [started, setStarted] = useState(false);
  const styles = useStyles();
  useEffect(() => {
    const update = () => {
      try {
        setConnected(
          navigator
            .getGamepads?.()
            .some((pad) => pad?.connected && pad.mapping === 'standard') ??
            false,
        );
      } catch {
        setConnected(false);
      }
    };
    update();
    window.addEventListener('gamepadconnected', update);
    window.addEventListener('gamepaddisconnected', update);
    return () => {
      window.removeEventListener('gamepadconnected', update);
      window.removeEventListener('gamepaddisconnected', update);
    };
  }, []);
  if (!connected || started) return null;
  return (
    <View testID="controller-help" style={styles.help}>
      <Button
        variant="text"
        onPress={() => {
          setStarted(true);
          onStart();
        }}
      >
        Use controller
      </Button>
      <Text style={styles.instructions}>
        D-pad / left stick: move cursor. A / ✕: select. B / ○: cancel. Click or
        Tab outside the board to leave controller input.
      </Text>
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  // Fitted lesson boards clip content to the square; keep the dismissible
  // connection prompt inside that square without changing board geometry.
  help: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    gap: 4,
    padding: 8,
    borderRadius: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },
  instructions: {
    fontFamily: theme.typography.body,
    fontSize: 12,
    color: theme.colors.inkMuted,
  },
}));
