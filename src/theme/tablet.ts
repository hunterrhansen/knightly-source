import { Platform } from 'react-native';

/** An iPad: portrait only, and laid out like the phone at the full width of
 * the screen. Browsers keep their own widths whatever they run on. */
export const tablet = Platform.OS === 'ios' && Platform.isPad;

/** A column's widest size, which on an iPad is the screen's own. */
export const columnMax = (max: number) => (tablet ? '100%' : max);
