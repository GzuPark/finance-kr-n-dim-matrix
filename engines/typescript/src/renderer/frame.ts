import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';

import type { CubeFrame, Point } from '../view/index.ts';

/** Half the thickness of a frame edge: a hairline that stays thin as the cube is zoomed. */
const EDGE_RADIUS = 0.011;
const UP = new Vector3(0, 1, 0);

/** The twelve edges of the box, each as its two end points. */
export function frameEdges({ min, max }: CubeFrame): readonly (readonly [Point, Point])[] {
  return ([0, 1, 2] as const).flatMap((own) => {
    const [first, second] = ([0, 1, 2] as const).filter((axis) => axis !== own);
    return [min[first!], max[first!]].flatMap((a) =>
      [min[second!], max[second!]].map((b): readonly [Point, Point] => {
        const end = (value: number): Point => {
          const point: [number, number, number] = [0, 0, 0];
          point[own] = value;
          point[first!] = a;
          point[second!] = b;
          return point;
        };
        return [end(min[own]), end(max[own])];
      }),
    );
  });
}

/** The faint cage around the blocks: all twelve edges as thin lines of `color` at `opacity`. */
export function buildFrame(frame: CubeFrame, color: string, opacity: number): Group {
  const group = new Group();
  const geometry = new CylinderGeometry(EDGE_RADIUS, EDGE_RADIUS, 1, 6);
  const material = new MeshBasicMaterial({ color: new Color(color), transparent: true, opacity, depthWrite: false, toneMapped: false });
  for (const [from, to] of frameEdges(frame)) {
    const along = new Vector3(...to).sub(new Vector3(...from));
    const edge = new Mesh(geometry, material);
    edge.position.set(...from).addScaledVector(along, 0.5);
    edge.quaternion.copy(new Quaternion().setFromUnitVectors(UP, along.clone().normalize()));
    edge.scale.y = along.length();
    group.add(edge);
  }
  return group;
}
