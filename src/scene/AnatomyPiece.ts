import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANATOMY } from './settings';

/**
 * A single anatomical specimen, coloured the way the tissue actually reads.
 * One piece exists at a time: the engine disposes the previous one before the
 * next arrives, so the layer never holds two organ meshes or two contexts.
 */
export type PieceKind = 'kidney' | 'lung';

export type Piece = {
  group: THREE.Group;
  update: (seconds: number) => void;
  dispose: () => void;
};

/* a kidney is shipped as its surface plus the vessels and ureter that enter the
   hilum: the interior is hidden, because a cut face reads as damage at 100px */
const FILES: Record<PieceKind, string[]> = {
  kidney: ['./models/kidney.glb', './models/kidney-vessels.glb'],
  lung: ['./models/lung.glb'],
};

const HIDE_KIDNEY = /papilla|pyramid|calyx|pelvis|hilum/;
const RIGHT_SIDE = /(^|_)(r|right)($|_)/;

/* full strength: a specimen has to hold its own against a dark teal page */
const LIFT = 0.1;

function tint(kind: PieceKind, name: string) {
  const n = name.toLowerCase();
  const pick = (hex: number, rough = 0.52) =>
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: rough,
      metalness: 0.0,
      emissive: new THREE.Color(hex).multiplyScalar(LIFT),
      side: THREE.DoubleSide,
    });

  if (kind === 'kidney') {
    if (n.includes('renal_vein') || n.includes('vena')) return pick(ANATOMY.vein, 0.5);
    if (n.includes('artery')) return pick(ANATOMY.artery, 0.5);
    if (n.includes('ureter')) return pick(ANATOMY.ureter, 0.55);
    if (n.includes('capsule')) return pick(ANATOMY.kidneyCapsule, 0.44);
    return pick(ANATOMY.kidneyCortex, 0.48);
  }
  /* segments and lobes first: a bronchopulmonary segment carries "bronch" in its name */
  if (n.includes('hilum')) return pick(ANATOMY.lungHilum);
  if (n.includes('segment') || n.includes('lobe') || n.includes('lingula')) return pick(ANATOMY.lungParenchyma, 0.62);
  if (n.includes('cartilage')) return pick(ANATOMY.cartilage, 0.45);
  if (n.includes('trachea') || n.includes('carina') || n.includes('bronch')) return pick(ANATOMY.airway, 0.5);
  return pick(ANATOMY.lungLobe, 0.62);
}

export function createAnatomyPiece(kind: PieceKind, target: number, onReady?: () => void): Piece {
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  group.add(spinner);
  let alive = true;
  let ready = false;

  const loader = new GLTFLoader();
  Promise.all(FILES[kind].map((url) => loader.loadAsync(url)))
    .then((gltfs) => {
      if (!alive) return;
      /* fit and centre in the model's own space: the group already carries the
         placement, so measuring in world space would push the specimen away */
      const organ = gltfs[0].scene;
      const box = new THREE.Box3().setFromObject(organ);
      const size = box.getSize(new THREE.Vector3());
      const centre = box.getCenter(new THREE.Vector3());
      const scale = target / Math.max(size.x, size.y, size.z);

      for (const gltf of gltfs) {
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const n = (m.name || '').toLowerCase();
          if (kind === 'kidney' && (HIDE_KIDNEY.test(n) || RIGHT_SIDE.test(n))) {
            m.visible = false;
            return;
          }
          m.material = tint(kind, m.name || '');
        });
        spinner.add(gltf.scene);
      }
      spinner.scale.setScalar(scale);
      spinner.position.copy(centre).multiplyScalar(-scale);
      ready = true;
      onReady?.();
      (window as any).__ngAnatomy = { kind, size: size.toArray(), scale };
      let vis = 0, tot = 0;
      spinner.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; tot++; if (m.visible) vis++; });
      console.info('[anatomy] loaded ' + kind + ' size=' + size.toArray().map((v) => v.toFixed(2)).join(',') + ' meshes=' + vis + '/' + tot + ' box=' + box.min.toArray().map((v:number)=>v.toFixed(2)).join(',') + '..' + box.max.toArray().map((v:number)=>v.toFixed(2)).join(','));
    })
    .catch(() => { /* the layer simply stays as it was */ });

  return {
    group,
    update: (seconds: number) => {
      if (!ready) return;
      spinner.rotation.y = seconds * 0.12;
      spinner.rotation.x = 0.12;
    },
    dispose: () => {
      alive = false;
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          const mat = m.material as THREE.Material | THREE.Material[];
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat.dispose();
        }
      });
      group.clear();
    },
  };
}
