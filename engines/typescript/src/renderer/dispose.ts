import { InstancedMesh, Material, Object3D, Texture } from 'three';

type Drawable = Object3D & { geometry?: { dispose(): void }; material?: Material | Material[] };

/** Frees the GPU resources of everything under `root`, and detaches it from its parent. */
export function disposeTree(root: Object3D): void {
  root.removeFromParent();
  root.traverse((object: Drawable) => {
    object.geometry?.dispose();
    for (const material of [object.material ?? []].flat()) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
    if (object instanceof InstancedMesh) object.dispose();
  });
}
