import { Platform, type ViewStyle } from 'react-native';

export type BevelColors = Readonly<{
  top: string;
  bottom: string;
  /** Hairline highlight along the top edge. */
  light: string;
  /** Hairline shade along the base. */
  dark: string;
  /** Soft light and shade just inside the edges; flat greys have none. */
  glow?: string;
  sink?: string;
}>;

/** A top-to-bottom gradient. React Native still names the property
 * experimental; its `bottom` fill stands in wherever it is not drawn. */
const shaded = (top: string, bottom: string): ViewStyle => {
  const image = `linear-gradient(180deg, ${top}, ${bottom})`;
  return {
    backgroundColor: bottom,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: image } as ViewStyle)
      : { experimental_backgroundImage: image }),
  };
};

/** A raised control's face: shaded, lit along its top edge and dark along its
 * base. Needs no border, which would repeat the gradient under itself. */
export const bevel = (colors: BevelColors): ViewStyle => ({
  ...shaded(colors.top, colors.bottom),
  boxShadow: [
    `inset 0px 1px 0px ${colors.light}`,
    `inset 0px -1px 0px ${colors.dark}`,
    colors.glow && `inset 0px 2px 4px ${colors.glow}`,
    colors.sink && `inset 0px -2px 4px ${colors.sink}`,
    '0px 1px 2px rgba(0, 0, 0, 0.3)',
  ]
    .filter(Boolean)
    .join(', '),
});

/** Keyboard focus: a ring just outside the control, so it never resizes it. */
export const focusRing = (color: string): ViewStyle => ({
  outlineWidth: 2,
  outlineStyle: 'solid',
  outlineColor: color,
  outlineOffset: 2,
});

/** For the Pressable around a face that draws `focusRing`: hides the
 * browser's own ring, so focus shows once. */
export const ownFocusRing =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none' } as unknown as ViewStyle)
    : {};
