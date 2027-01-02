import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../theme/theme';
import {
  crescentPath,
  knightEye,
  knightLitPath,
  knightPath,
  knightTransform,
  markShadow,
  tileDarkSquares,
} from './brand-mark-geometry';

const shadow = `translate(${markShadow} ${markShadow})`;
const placeKnight = `translate(${knightTransform.x} ${knightTransform.y}) scale(${knightTransform.scale})`;

/** The app icon as a rounded tile: a green knight and a moon on a night board. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <BrandBoard />
      <BrandMoon />
      <BrandKnight eye />
    </Svg>
  );
}

// The mark's parts, in its 100-unit box, for art that moves them separately.

export function BrandBoard() {
  const { colors } = useTheme().theme;
  return (
    <>
      <Rect
        x="4"
        y="8"
        width="92"
        height="88"
        rx="22"
        fill={colors.brandShadow}
      />
      <Rect x="4" y="4" width="92" height="88" rx="22" fill={colors.line} />
      {tileDarkSquares.map((d) => (
        <Path key={d} d={d} fill={colors.surfaceMuted} />
      ))}
    </>
  );
}

export function BrandMoon() {
  const { theme } = useTheme();
  return (
    <>
      <Path
        d={crescentPath}
        transform={shadow}
        fill={theme.colors.brandShadow}
      />
      <Path d={crescentPath} fill={theme.boardAnnotations.hintGold} />
    </>
  );
}

export function BrandKnight({ eye = false }: { eye?: boolean }) {
  const { colors } = useTheme().theme;
  return (
    <>
      <G transform={shadow}>
        <Path
          d={knightPath}
          transform={placeKnight}
          fill={colors.brandShadow}
        />
      </G>
      <Path d={knightPath} transform={placeKnight} fill={colors.brandShade} />
      <Path d={knightLitPath} transform={placeKnight} fill={colors.brand} />
      {eye && <Circle {...knightEye} fill={colors.surfaceMuted} />}
    </>
  );
}
