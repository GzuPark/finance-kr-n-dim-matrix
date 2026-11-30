import { AdditiveBlending, BufferAttribute, CanvasTexture, CapsuleGeometry, Color, Group, Mesh, MeshStandardMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { BufferGeometry } from 'three';

import type { CubeFrame, Point } from '../view/index.ts';
import type { Corner } from './corner.ts';
import type { AxesLook, Theme } from './palette.ts';

/** Half the thickness of a bar, a little more than a frame edge so the three stand out from the cage. */
const BAR_RADIUS = 0.035;
const JOINT_RADIUS = 0.09;
const GLOW_SIZE = 0.55;
const UP = new Vector3(0, 1, 0);

/** The point of the frame at `corner`. */
export const cornerPoint = ({ min, max }: CubeFrame, corner: Corner): Point => [corner[0] > 0 ? max[0] : min[0], corner[1] > 0 ? max[1] : min[1], corner[2] > 0 ? max[2] : min[2]];

export type Bar = { readonly from: Point; readonly to: Point };

/** The three bars of the axes in the order account, product, metric: each runs from `corner` along its axis to the other side of the frame. */
export function bracketBars(frame: CubeFrame, corner: Corner): readonly [Bar, Bar, Bar] {
  const from = cornerPoint(frame, corner);
  const bar = (own: 0 | 1 | 2): Bar => {
    const to: [number, number, number] = [...from];
    to[own] = corner[own] > 0 ? frame.min[own] : frame.max[own];
    return { from, to };
  };
  return [bar(0), bar(1), bar(2)];
}

/** A bar along +y from the origin with round ends, whose colour fades from `near` at the origin to `far` at its end. */
function fadingBar(length: number, color: Color, { near, far }: AxesLook['bar']): BufferGeometry {
  const geometry = new CapsuleGeometry(BAR_RADIUS, length, 6, 14);
  geometry.translate(0, length / 2, 0);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 4);
  for (let index = 0; index < position.count; index += 1) {
    const along = Math.min(1, Math.max(0, position.getY(index) / length));
    colors.set([color.r, color.g, color.b, near + (far - near) * along], index * 4);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 4));
  return geometry;
}

function glowTexture(color: Color): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context !== null) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, `rgba(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}, 0.5)`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export type Bracket = {
  readonly group: Group;
  /** Moves the three bars and the joint to `corner`. */
  place(corner: Corner): void;
};

/** The three bars of the axes with a soft joint where they meet, for `frame`. `color` is the theme's label colour. */
export function buildBracket(frame: CubeFrame, theme: Theme, color: string, look: AxesLook['bar']): Bracket {
  const group = new Group();
  const tint = new Color(color);
  const lengths = [0, 1, 2].map((axis) => frame.max[axis]! - frame.min[axis]!);
  const soft = () => new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, roughness: 0.4, metalness: 0.05, depthWrite: false });
  const bars = lengths.map((length) => {
    const bar = new Mesh(fadingBar(length, tint, look), soft());
    group.add(bar);
    return bar;
  });
  const joint = new Mesh(new SphereGeometry(JOINT_RADIUS, 24, 16), new MeshStandardMaterial({ color: tint, transparent: true, opacity: look.near, roughness: 0.3, metalness: 0.05, depthWrite: false }));
  const glow = new Sprite(new SpriteMaterial({ map: glowTexture(tint), transparent: true, depthWrite: false, toneMapped: false, ...(theme === 'dark' && { blending: AdditiveBlending }) }));
  glow.scale.setScalar(GLOW_SIZE);
  group.add(joint, glow);
  return {
    group,
    place(corner) {
      bracketBars(frame, corner).forEach(({ from, to }, axis) => {
        const bar = bars[axis]!;
        bar.position.set(...from);
        bar.quaternion.setFromUnitVectors(UP, new Vector3(...to).sub(new Vector3(...from)).normalize());
      });
      const [{ from }] = bracketBars(frame, corner);
      joint.position.set(...from);
      glow.position.set(...from);
    },
  };
}
