import type { CubeTone } from '../view/index.ts';

/** Colour-blind-safe hues, one per cell state. The lightness differs too, so the tones also read apart in grey. */
export const TONE_COLOR: Record<CubeTone, number> = {
  value: 0x56b4e9,
  exempt: 0x009e73,
  deferred: 0xe69f00,
  allowed: 0x9aa5b1,
  pending: 0xcc79a7,
};

/** The text on a block of each tone, dark or light, whichever contrasts more with the tone. */
export const TONE_INK: Record<CubeTone, string> = {
  value: '#0d1520',
  exempt: '#0d1520',
  deferred: '#0d1520',
  allowed: '#0d1520',
  pending: '#0d1520',
};

/** Which kind of page the cube sits on, and whether the page shows through behind it. */
export type Appearance = {
  /** Sets the label colour and the colours of a filled background. Default `'dark'`. */
  readonly theme?: 'dark' | 'light';
  /** `'transparent'` lets the page behind the canvas show through. Default `'transparent'`, so the host supplies the backdrop and the theme has to suit it. `'filled'` paints the theme's own backdrop. */
  readonly background?: 'filled' | 'transparent';
};

export type Theme = NonNullable<Appearance['theme']>;

export function appearanceOf(appearance: Appearance | undefined): Required<Appearance> {
  return { theme: appearance?.theme ?? 'dark', background: appearance?.background ?? 'transparent' };
}

/** A new theme has to fill every field before the code compiles. */
export const THEME_COLORS: Record<Theme, { readonly label: string; readonly selected: string; readonly background: { readonly flat: number; readonly top: string; readonly bottom: string; readonly glow: string; readonly glowEdge: string } }> = {
  dark: {
    label: '#e8edf3',
    selected: '#ff3b3b',
    background: { flat: 0x11151c, top: '#16213a', bottom: '#05070b', glow: 'rgba(70, 100, 190, 0.28)', glowEdge: 'rgba(70, 100, 190, 0)' },
  },
  light: {
    label: '#1a2233',
    selected: '#d4001a',
    background: { flat: 0xf3f6fa, top: '#ffffff', bottom: '#e6ebf3', glow: 'rgba(255, 255, 255, 0.9)', glowEdge: 'rgba(255, 255, 255, 0)' },
  },
};
