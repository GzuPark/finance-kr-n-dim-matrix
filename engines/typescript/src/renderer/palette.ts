import type { CubeTone } from '../view/index.ts';

/**
 * One colour per cell state: four Okabe-Ito hues and a grey for `allowed`. Some pairs come close under colour-vision
 * deficiency, Okabe-Ito pairs included and `allowed` and `pending` most of all. Value, deferred and allowed are about as
 * light, and so are allowed and pending. So the 2D table's text, not the colour alone, tells the state. Measured in
 * RUST_ENGINE.md "색의 값".
 */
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

/**
 * The light rim drawn round the text on a block. The lit face ranges from near black to light as the view turns, so no
 * one text colour reads on it from every side; the text reads on its rim instead, whatever the light.
 */
export const LETTERING_HALO = '#e8edf3';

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

/** How the frame and the three bars at its corner look on one theme. The lines and the titles take the theme's label colour. */
export type AxesLook = {
  readonly frame: { readonly opacity: number };
  /** The bars fade from `near` at the corner to `far` at their end. */
  readonly bar: { readonly near: number; readonly far: number };
};

type ThemeColors = {
  readonly label: string;
  readonly selected: string;
  readonly axes: AxesLook;
  readonly background: { readonly flat: number; readonly top: string; readonly bottom: string; readonly glow: string; readonly glowEdge: string };
};

/** A new theme has to fill every field before the code compiles. */
export const THEME_COLORS: Record<Theme, ThemeColors> = {
  dark: {
    label: '#e8edf3',
    selected: '#ff3b3b',
    axes: {
      frame: { opacity: 0.08 },
      bar: { near: 0.7, far: 0.35 },
    },
    background: { flat: 0x11151c, top: '#16213a', bottom: '#05070b', glow: 'rgba(70, 100, 190, 0.28)', glowEdge: 'rgba(70, 100, 190, 0)' },
  },
  light: {
    label: '#1a2233',
    selected: '#d4001a',
    axes: {
      frame: { opacity: 0.1 },
      bar: { near: 0.55, far: 0.28 },
    },
    background: { flat: 0xf3f6fa, top: '#ffffff', bottom: '#e6ebf3', glow: 'rgba(255, 255, 255, 0.9)', glowEdge: 'rgba(255, 255, 255, 0)' },
  },
};

/** The colours a page needs to match the cube: each tone's, and the selection's on `theme`. CSS hex strings. */
export type Colors = {
  readonly tones: Readonly<Record<CubeTone, string>>;
  readonly selected: string;
};

const hex = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`;

/** The colours the cube draws with, for a legend or a table beside it. `null` and `undefined` are the dark theme. */
export function colors(theme?: Theme | null): Colors {
  const tones = Object.fromEntries(Object.entries(TONE_COLOR).map(([tone, colour]) => [tone, hex(colour)])) as Record<CubeTone, string>;
  return { tones, selected: THEME_COLORS[theme ?? 'dark'].selected };
}
