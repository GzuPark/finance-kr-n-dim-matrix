import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, CanvasTexture, Quaternion, SRGBColorSpace, Vector3 } from 'three';

import type { CubeCell, CubeFocus, CubeHeader, CubeModel, Point } from '../view/index.ts';
import type { ViewBox } from './camera.ts';
import { CELL_EDGE, cellKey } from './cells.ts';
import { fitLabel, MARK_SCALE } from './fit-text.ts';
import { layoutHeaders } from './header-layout.ts';
import type { HeaderBox } from './header-layout.ts';
import { TONE_INK } from './palette.ts';
import { fontOf, measureText, TEXT_DENSITY } from './text-canvas.ts';

/** The face of a cell lies this far from its centre, and text stands a hair in front of it. */
const FACE = CELL_EDGE / 2 + 0.004;
/** Room kept at the cell's edge for its rounded corners. */
const CELL_PADDING = 0.06;
const HEADER_SIZE = 0.2;
const HEADER_PADDING = 0.04;
/** A longer header name is made smaller to this width, so the whole view is not shrunk for one name. */
const HEADER_MAX_WIDTH = 3.2;
const HEADER_MIN_SIZE = 0.15;
const LINE_HEIGHT = 1.15;
const TEXT_ORDER = 2;

export type Front = {
  readonly group: Group;
  /** The room the names take beside the slice, from its centre in the plane of the view. `undefined` with no header. */
  readonly around: ViewBox | undefined;
  /** 0 hides the text and 1 shows it. */
  setOpacity(opacity: number): void;
  /** Makes the text of each of `cells` again, or takes it away from one that has none now. The names stay. */
  relabel(cells: readonly CubeCell[]): void;
};

function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * TEXT_DENSITY));
  canvas.height = Math.max(1, Math.ceil(height * TEXT_DENSITY));
  return [canvas, canvas.getContext('2d')];
}

/** The text of one cell, with its footnote numbers as small raised digits after the last line. */
function labelTexture(text: string, marks: string | undefined, color: string): CanvasTexture {
  const [canvas, context] = canvasOf(CELL_EDGE, CELL_EDGE);
  if (context !== null) {
    const box = { width: CELL_EDGE - CELL_PADDING * 2, height: CELL_EDGE - CELL_PADDING * 2 };
    const { lines, size } = fitLabel(text, marks, measureText, box);
    const pixels = size * TEXT_DENSITY;
    context.fillStyle = color;
    context.textBaseline = 'middle';
    context.font = fontOf(pixels);
    const lineHeight = pixels * LINE_HEIGHT;
    const top = canvas.height / 2 - (lineHeight * lines.length) / 2 + lineHeight / 2;
    lines.forEach((line, index) => {
      const marked = index === lines.length - 1 ? marks : undefined;
      const lineWidth = context.measureText(line).width;
      const markWidth = marked === undefined ? 0 : measureText(marked) * pixels * MARK_SCALE;
      const left = (canvas.width - lineWidth - markWidth) / 2;
      const y = top + index * lineHeight;
      context.fillText(line, left, y);
      if (marked === undefined) return;
      context.font = fontOf(pixels * MARK_SCALE);
      context.fillText(marked, left + lineWidth + 1, y - pixels * 0.32);
      context.font = fontOf(pixels);
    });
  }
  return textureOf(canvas);
}

const textMaterial = (map: CanvasTexture): MeshBasicMaterial => new MeshBasicMaterial({ map, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });

/** The viewer's right, up and toward as one rotation. */
function facing({ toward, up }: CubeFocus): Quaternion {
  const t = new Vector3(...toward);
  const u = new Vector3(...up);
  const r = new Vector3().crossVectors(u, t);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(r, u, t));
}

function headerTexture(text: string, color: string): { readonly texture: CanvasTexture; readonly width: number; readonly height: number } {
  const probe = measureText(text);
  const size = Math.max(HEADER_MIN_SIZE, Math.min(HEADER_SIZE, HEADER_MAX_WIDTH / Math.max(probe, 0.01)));
  const width = probe * size + HEADER_PADDING * 2;
  const height = size * LINE_HEIGHT + HEADER_PADDING;
  const [canvas, context] = canvasOf(width, height);
  if (context !== null) {
    context.fillStyle = color;
    context.textBaseline = 'middle';
    context.font = fontOf(size * TEXT_DENSITY);
    context.fillText(text, HEADER_PADDING * TEXT_DENSITY, canvas.height / 2);
  }
  return { texture: textureOf(canvas), width: canvas.width / TEXT_DENSITY, height: canvas.height / TEXT_DENSITY };
}

/**
 * The values on the slice's cells and the names of its rows and columns, as planes that face the viewer of
 * `model.focus`. `color` is the theme's text colour, used for the names and for cells that have no block.
 * `undefined` outside the front view.
 */
export function buildFront(model: CubeModel, color: string): Front | undefined {
  const { focus } = model;
  if (model.view.mode !== 'front' || focus === undefined) return undefined;
  const group = new Group();
  const materials = new Set<MeshBasicMaterial>();
  const labels = new Map<string, Mesh>();
  let opacity = 0;
  const rotation = facing(focus);
  const toward = new Vector3(...focus.toward);
  const across = new Vector3().crossVectors(new Vector3(...focus.up), toward);
  const up = new Vector3(...focus.up);
  const center = new Vector3(...focus.center);
  const place = (mesh: Mesh, at: Vector3, angle = 0): void => {
    mesh.position.copy(at).addScaledVector(toward, FACE);
    mesh.quaternion.copy(rotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle));
    mesh.renderOrder = TEXT_ORDER;
    group.add(mesh);
  };
  const face = new PlaneGeometry(CELL_EDGE, CELL_EDGE);
  const addLabel = (cell: CubeCell): void => {
    if (cell.label === undefined) return;
    const ink = cell.shape === 'block' ? TONE_INK[cell.tone] : color;
    const material = textMaterial(labelTexture(cell.label.text, cell.label.marks?.join(','), ink));
    material.opacity = opacity;
    materials.add(material);
    const mesh = new Mesh(face, material);
    labels.set(cellKey(cell), mesh);
    place(mesh, new Vector3(...cell.at));
  };
  const removeLabel = (cell: CubeCell): void => {
    const mesh = labels.get(cellKey(cell));
    if (mesh === undefined) return;
    const material = mesh.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
    materials.delete(material);
    labels.delete(cellKey(cell));
    group.remove(mesh);
  };
  model.cells.forEach(addLabel);
  const view = (point: Point): [number, number] => {
    const offset = new Vector3(...point).sub(center);
    return [offset.dot(across), offset.dot(up)];
  };
  const names = model.headers.map((header: CubeHeader) => ({ header, ...headerTexture(header.text, color) }));
  const boxes: HeaderBox[] = names.map(({ header, width, height }) => {
    const away = new Vector3(...header.away);
    return { width, height, at: view(header.at), away: [away.dot(across), away.dot(up)] };
  });
  const { items, bounds } = layoutHeaders(boxes);
  names.forEach(({ texture, width, height }, index) => {
    const layout = items[index];
    if (layout === undefined) return;
    const material = textMaterial(texture);
    materials.add(material);
    const geometry = new PlaneGeometry(width, height).translate(-(layout.anchor[0] - 0.5) * width, -(layout.anchor[1] - 0.5) * height, 0);
    const origin = center.clone().addScaledVector(across, layout.origin[0]).addScaledVector(up, layout.origin[1]);
    place(new Mesh(geometry, material), origin, layout.angle);
  });
  return {
    group,
    around: bounds,
    setOpacity(next) {
      opacity = next;
      for (const material of materials) material.opacity = opacity;
    },
    relabel(cells) {
      for (const cell of cells) {
        removeLabel(cell);
        addLabel(cell);
      }
    },
  };
}
