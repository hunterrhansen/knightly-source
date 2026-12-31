import { useEffect, useLayoutEffect, useRef } from 'react';
import { createGamepadReader, type GamepadCommand } from './gamepad';

/** Browser-only hook, consumed by the web focus adapters. Focus owns input. */
export function useGamepadInput(options: {
  ownsFocus: () => boolean;
  onCommand: (command: GamepadCommand) => void;
  onDisconnect?: () => void;
}) {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    if (typeof navigator.getGamepads !== 'function') return;
    const reader = createGamepadReader();
    let controller: string | undefined;
    let frame = 0;
    const reset = () => {
      reader.reset();
      controller = undefined;
    };
    const disconnect = (event: GamepadEvent) => {
      if (controller === `${event.gamepad.index}:${event.gamepad.id}`) {
        if (latest.current.ownsFocus()) latest.current.onDisconnect?.();
        reset();
      }
    };
    const focusChanged = () => {
      if (!latest.current.ownsFocus()) reset();
    };
    const poll = (now: number) => {
      frame = requestAnimationFrame(poll);
      if (
        document.hidden ||
        !document.hasFocus() ||
        !latest.current.ownsFocus()
      ) {
        reset();
        return;
      }
      let pads: (Gamepad | null)[];
      try {
        pads = navigator.getGamepads();
      } catch {
        // Permissions Policy can deny access even when the API exists.
        reset();
        return;
      }
      const pad = pads.find(
        (pad) => pad?.connected && pad.mapping === 'standard',
      );
      const identity = pad ? `${pad.index}:${pad.id}` : undefined;
      if (controller !== identity) {
        if (controller) latest.current.onDisconnect?.();
        reader.reset();
        controller = identity;
      }
      if (!pad) return;
      const command = reader.read(pad, now);
      if (command) latest.current.onCommand(command);
    };
    // Even a quick blur/refocus between animation frames disarms held input.
    window.addEventListener('blur', reset);
    document.addEventListener('focusin', focusChanged);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('gamepaddisconnected', disconnect);
    frame = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('blur', reset);
      document.removeEventListener('focusin', focusChanged);
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('gamepaddisconnected', disconnect);
    };
  }, []);
}
