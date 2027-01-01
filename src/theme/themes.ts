import { tokens } from './tokens';

/** Knightly's only theme: the night palette (dark mode only; see
 * docs/technology-decisions.md#dark-only-theme). */
export const darkTheme = {
  ...tokens,
  colors: {
    page: '#161513',
    surface: '#24221f',
    surfaceMuted: '#302d29',
    line: '#3b3834',
    /** A panel lifted above the page: the verdict sheet, result cards. */
    raised: '#2b2925',
    /** A well cut into a surface: a segmented track, chips on a raised panel. */
    sunken: '#1a1917',
    /** An unfilled progress track, and the lesson segment being played. */
    track: '#3a3733',
    trackCurrent: '#625d55',
    ink: '#f2f1ec',
    inkMuted: '#aba89f',
    brand: '#6cc23a',
    /** The brand mark's and mascot's darker green. */
    brandLedge: '#3f8a18',
    /** The splash tile's ledge (scripts/generate-brand.mjs). */
    brandTileLedge: '#4a9620',
    /** The brand tile's darker board squares. */
    brandSquare: '#5eb22f',
    onBrand: '#13200c',
    brandText: '#8ad850',
    /** Brand-tinted rows (Callout) under ink text. */
    brandTint: 'rgba(108,194,58,0.12)',
    dangerText: '#ff8f85',
    /** The one weakest item in a chart or list, always with its word. */
    weak: '#ff8f6b',
    weakTint: 'rgba(255,143,107,0.16)',
    focus: '#8cc8ff',
    sky: '#49a8f2',
    skyLedge: '#2577bb',
    onSky: '#08192a',
    gold: '#ffc233',
    goldLedge: '#c28c00',
    onGold: '#2a1d00',
    goldText: '#ffc233',
    flame: '#ff9600',
    boardSelection: '#e9b949',
    boardRejection: '#c33b36',
    boardRejectionFill: '#f4b2ab',
    onBoardRejection: '#ffffff',
    boardCoordinate: '#1d2618',
    boardLight: '#d9dfc2',
    boardDark: '#6f9450',
    // Board markings the Calm palette replaces (see preferences.tsx).
    boardCoordinateOnDark: '#13200c',
    boardMarker: '#13200c',
    boardCaptureTint: 'transparent',
  },
  /** Raised controls (see bevel.ts). Primary is deeper than `brand` so its
   * white label stays readable. */
  bevels: {
    primary: {
      top: '#519331',
      bottom: '#3d7821',
      light: 'rgba(160, 232, 104, 0.55)',
      dark: '#2c5c16',
      glow: 'rgba(140, 216, 84, 0.32)',
      sink: 'rgba(36, 76, 17, 0.55)',
    },
    gold: {
      top: '#ffcb52',
      bottom: '#eba61f',
      light: 'rgba(255, 240, 190, 0.75)',
      dark: '#a86f00',
      glow: 'rgba(255, 232, 160, 0.5)',
      sink: 'rgba(170, 110, 0, 0.45)',
    },
    sky: {
      top: '#5cb4f6',
      bottom: '#3a93dd',
      light: 'rgba(200, 232, 255, 0.6)',
      dark: '#2577bb',
    },
    secondary: {
      top: '#403c38',
      bottom: '#332f2c',
      light: 'rgba(255, 255, 255, 0.1)',
      dark: 'rgba(0, 0, 0, 0.32)',
    },
    /** The chosen segment of a segmented control. */
    selected: {
      top: '#4a4641',
      bottom: '#3a3632',
      light: 'rgba(255, 255, 255, 0.12)',
      dark: 'rgba(0, 0, 0, 0.32)',
    },
  },
  onPrimary: '#ffffff',
  /** Cards and panels: lit along the top edge, with no outline. */
  cardShadow:
    'inset 0px 1px 0px rgba(255, 255, 255, 0.06), 0px 1px 2px rgba(0, 0, 0, 0.35)',
  /** Opacity of the legal-move dot and capture ring over the squares. */
  boardMarkerAlpha: { dot: 0.45, ring: 0.6 },
};
