import * as THREE from 'three';

export type SculptField = (x: number, y: number, z: number) => number;

/** Smooth union of signed distances: muscles fuse into skin, not intersecting balls. */
export const smoothUnion = (a: number, b: number, radius: number) => {
  const h = Math.max(radius - Math.abs(a - b), 0) / radius;
  return Math.min(a, b) - h * h * radius * 0.25;
};

export const ellipsoidDistance = (
  x: number, y: number, z: number,
  cx: number, cy: number, cz: number, rx: number, ry: number, rz: number
) => {
  const px = x - cx, py = y - cy, pz = z - cz;
  const k0 = Math.hypot(px / rx, py / ry, pz / rz);
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  if (k0 < 0.00001) return -Math.min(rx, ry, rz);
  return k0 * (k0 - 1) / k1;
};

/**
 * Rounded box (superellipsoid-like) distance: a controllable slab with flat
 * faces and a rounded corner radius. Ellipsoid stacking only ever produces
 * bulbous blobs; a dragon muzzle needs a *wedge* — flat bridge, flat sides,
 * a wide flat upper lip. `radius` must not exceed the smallest half-extent.
 */
export const roundBoxDistance = (
  x: number, y: number, z: number,
  cx: number, cy: number, cz: number,
  hx: number, hy: number, hz: number, radius: number
) => {
  const r = Math.min(radius, hx * 0.99, hy * 0.99, hz * 0.99);
  const qx = Math.abs(x - cx) - (hx - r);
  const qy = Math.abs(y - cy) - (hy - r);
  const qz = Math.abs(z - cz) - (hz - r);
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

/** Rounded subtraction: b is carved out of a with a soft seam. */
export const smoothSubtract = (a: number, b: number, radius: number) => {
  const h = Math.max(0, Math.min(1, 0.5 - 0.5 * (a + b) / radius));
  return a * (1 - h) + (a + b) * h + h * h * radius;
};

/** Intersection of two distances, with a rounded seam. */
export const smoothIntersect = (a: number, b: number, radius: number) => {
  const h = Math.max(radius - Math.abs(a - b), 0) / radius;
  return Math.max(a, b) + h * h * radius * 0.25;
};

export function fieldNormal(field: SculptField, p: THREE.Vector3) {
  const e = 0.001;
  return new THREE.Vector3(
    field(p.x + e, p.y, p.z) - field(p.x - e, p.y, p.z),
    field(p.x, p.y + e, p.z) - field(p.x, p.y - e, p.z),
    field(p.x, p.y, p.z + e) - field(p.x, p.y, p.z - e)
  ).normalize();
}

/** Isosurface sculpt, indexed by shared grid edges. A genuine closed 3D surface. */
export function sculptSurface(field: SculptField, min: THREE.Vector3, max: THREE.Vector3, resolution = 64) {
  const nx = resolution, ny = Math.ceil(resolution * (max.y - min.y) / (max.x - min.x));
  const nz = Math.ceil(resolution * (max.z - min.z) / (max.x - min.x));
  const sx = (max.x - min.x) / nx, sy = (max.y - min.y) / ny, sz = (max.z - min.z) / nz;
  const strideY = nx + 1, strideZ = (nx + 1) * (ny + 1);
  const count = strideZ * (nz + 1);
  const values = new Float32Array(count);
  for (let z = 0; z <= nz; z++) for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
    values[x + y * strideY + z * strideZ] = field(min.x + x * sx, min.y + y * sy, min.z + z * sz);
  }
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  const edges = new Map<string, number>();
  const point = (id: number) => {
    const z = Math.floor(id / strideZ);
    const y = Math.floor((id - z * strideZ) / strideY);
    const x = id % strideY;
    return new THREE.Vector3(min.x + x * sx, min.y + y * sy, min.z + z * sz);
  };
  const vertex = (a: number, b: number) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    const existing = edges.get(key);
    if (existing !== undefined) return existing;
    // 两个顶点都恰好落在等值面上（value 都为 0）时，t = 0/0 会产生 NaN 顶点。
    // 这在细小凹口（眼窝、鼻孔）的高分辨率采样里会真实发生，必须兜底。
    const denom = values[a] - values[b];
    const t = Math.abs(denom) < 1e-12 ? 0.5 : values[a] / denom;
    const p = point(a).lerp(point(b), t);
    const n = fieldNormal(field, p);
    const id = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    edges.set(key, id);
    return id;
  };
  const triangle = (a: number, b: number, c: number) => {
    const p = (i: number) => new THREE.Vector3().fromArray(positions, i * 3);
    const face = p(b).sub(p(a)).cross(p(c).sub(p(a)));
    const normal = new THREE.Vector3().fromArray(normals, a * 3);
    if (face.dot(normal) < 0) indices.push(a, c, b);
    else indices.push(a, b, c);
  };
  const tetrahedra = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = x + y * strideY + z * strideZ;
    const cube = [i, i + 1, i + 1 + strideY, i + strideY, i + strideZ, i + 1 + strideZ, i + 1 + strideY + strideZ, i + strideY + strideZ];
    if (cube.every(v => values[v] < 0) || cube.every(v => values[v] >= 0)) continue;
    for (const tet of tetrahedra) {
      const inside = tet.map(v => cube[v]).filter(v => values[v] < 0);
      const outside = tet.map(v => cube[v]).filter(v => values[v] >= 0);
      if (inside.length === 1) triangle(vertex(inside[0], outside[0]), vertex(inside[0], outside[1]), vertex(inside[0], outside[2]));
      else if (inside.length === 3) triangle(vertex(outside[0], inside[0]), vertex(outside[0], inside[1]), vertex(outside[0], inside[2]));
      else if (inside.length === 2) {
        const a = vertex(inside[0], outside[0]), b = vertex(inside[0], outside[1]);
        const c = vertex(inside[1], outside[0]), d = vertex(inside[1], outside[1]);
        triangle(a, b, c);
        triangle(b, d, c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
