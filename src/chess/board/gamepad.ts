export type GamepadCommand =
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'activate'
  | 'cancel';

type Pad = Readonly<{
  buttons: readonly Readonly<{ pressed: boolean }>[];
  axes: readonly number[];
}>;

/** Standard browser mapping: physical bottom/right face buttons, D-pad, left stick. */
export function createGamepadReader() {
  let armed = false;
  let previous: GamepadCommand | undefined;
  let repeatAt = 0;
  return {
    reset() {
      armed = false;
      previous = undefined;
      repeatAt = 0;
    },
    read(pad: Pad, now: number): GamepadCommand | undefined {
      const pressed = (index: number) => pad.buttons[index]?.pressed;
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      // Resolve diagonals to one square at a time; stick noise never moves it.
      const direction: GamepadCommand | undefined = pressed(12)
        ? 'ArrowUp'
        : pressed(13)
          ? 'ArrowDown'
          : pressed(14)
            ? 'ArrowLeft'
            : pressed(15)
              ? 'ArrowRight'
              : Math.max(Math.abs(x), Math.abs(y)) < 0.5
                ? undefined
                : Math.abs(x) > Math.abs(y)
                  ? x < 0
                    ? 'ArrowLeft'
                    : 'ArrowRight'
                  : y < 0
                    ? 'ArrowUp'
                    : 'ArrowDown';
      const command = pressed(1)
        ? 'cancel'
        : pressed(0)
          ? 'activate'
          : direction;
      // Connecting, changing focus or opening promotion requires a neutral
      // frame. A held confirm must never choose a promotion or a second move.
      if (!armed) {
        if (!command) armed = true;
        return undefined;
      }
      if (!command) {
        previous = undefined;
        return undefined;
      }
      if (command !== previous) {
        const wasCancel = previous === 'cancel';
        previous = command;
        repeatAt = now + 320;
        // Releasing B while still holding A must not activate anything.
        if (wasCancel && command === 'activate') return undefined;
        return command;
      }
      if (command !== 'activate' && command !== 'cancel' && now >= repeatAt) {
        repeatAt = now + 120;
        return command;
      }
      return undefined;
    },
  };
}
