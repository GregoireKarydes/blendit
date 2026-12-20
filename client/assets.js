// Modèles 3D du pack KayKit « City Builder Bits » (CC0, Kay Lousberg) : immeubles, voitures, mobilier urbain.
// Chaque modèle est fusionné en une seule géométrie posée au sol, centrée, et mesurée, prête pour des instances.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const NAMES = ['building_A', 'building_B', 'building_C', 'building_D', 'building_E', 'building_F', 'building_G', 'building_H',
  'car_sedan', 'car_taxi', 'car_hatchback', 'car_stationwagon', 'car_police', 'streetlight', 'bench', 'bush', 'trash_A', 'dumpster', 'firehydrant', 'box_A'];
const KIT = {};
let material = null;

export function kit(name) { return KIT[name] || null; }
export function kitMaterial() { return material; }

export async function loadKit(base = '/kaykit/') {
  if (Object.keys(KIT).length) return true;
  const loader = new GLTFLoader();
  const one = async (name) => {
    const g = await loader.loadAsync(base + name + '.gltf');
    g.scene.updateMatrixWorld(true);
    const parts = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (!material && o.material?.map) { const map = o.material.map; map.colorSpace = THREE.SRGBColorSpace; material = new THREE.MeshLambertMaterial({ map }); }
      const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      parts.push(geo.index ? geo.toNonIndexed() : geo);
    });
    let geo = mergeGeometries(parts); geo.computeBoundingBox();
    let bb = geo.boundingBox, size = bb.getSize(new THREE.Vector3());
    // les voitures doivent avancer selon +x, comme les nôtres
    if (name.startsWith('car_') && size.z > size.x) { geo.rotateY(Math.PI / 2); geo.computeBoundingBox(); bb = geo.boundingBox; size = bb.getSize(new THREE.Vector3()); }
    const c = bb.getCenter(new THREE.Vector3()); geo.translate(-c.x, -bb.min.y, -c.z);
    KIT[name] = { geo, size };
  };
  try { await Promise.all(NAMES.map(one)); return true; } catch (e) { console.warn('Modèles 3D indisponibles, formes simples à la place', e); return false; }
}
