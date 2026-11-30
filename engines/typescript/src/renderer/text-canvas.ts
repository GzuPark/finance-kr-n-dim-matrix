export const FONT_FAMILY = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';

/** Canvas pixels per cube unit for text that sits on a cell face or beside a slice. */
export const TEXT_DENSITY = 280;

const BOLD = '600';

export const fontOf = (size: number, weight = BOLD): string => `${weight} ${size}px ${FONT_FAMILY}`;

let shared: CanvasRenderingContext2D | null | undefined;

/** The width of a text at a size of one, read from a 2D canvas. Zero where a canvas has no 2D context. */
export function measureText(text: string): number {
  if (shared === undefined) shared = document.createElement('canvas').getContext('2d');
  if (shared === null) return 0;
  shared.font = fontOf(100);
  return shared.measureText(text).width / 100;
}
