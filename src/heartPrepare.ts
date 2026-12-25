/* Great vessels: repair what the atlas export damaged, and complete what it never carried.
 *
 * The specimen in public/models/heart.glb is a cut derivative: the myocardium, the right
 * atrium and the tricuspid valve are whole, the ascending aorta survives as one good tube,
 * and everything else above the base was clipped away by the exporter and left as flat
 * sheets lying on the model's bounding-box planes plus a handful of fragments in mid-air.
 * That is what reads as "the arteries are flying in the air and that piece is somewhere
 * else": they are literally sheets on a box face, and pieces with no connection to the heart.
 *
 * So this module does three things, all in the model's own coordinates, and returns geometry
 * only - the caller owns materials and parenting:
 *   1. deletes the clip sheets and the floating fragments,
 *   2. splits the coronary trees off the vessel meshes so they can ride the ventricular wall,
 *   3. builds the great vessels the export lost - the aortic arch from the aorta's own cut
 *      rim, the pulmonary trunk and its two branches, both venae cavae and the pulmonary
 *      veins - each starting inside the tissue it leaves, so nothing has a seam to float at.
 */

import * as THREE from 'three';

/* Great vessels: repair what the atlas export damaged, and complete what it never carried.
 *
 * The specimen in public/models/heart.glb is a cut derivative: the myocardium, the right
 * atrium and the tricuspid valve are whole, the ascending aorta survives as one good tube,
 * and everything else above the base was clipped away by the exporter and left as flat
 * sheets lying on the model's bounding-box planes plus a handful of fragments in mid-air.
 * That is what reads as "the arteries are flying in the air and that piece is somewhere
 * else": they are literally sheets on a box face, and pieces with no connection to the heart.
 *
 * So this module does three things, all in the model's own coordinates:
 *   1. deletes the clip sheets and the floating fragments,
 *   2. splits the coronary trees off the vessel meshes so they can ride the ventricular wall,
 *   3. builds the great vessels the export lost - the aortic arch from the aorta's own cut
 *      rim, the pulmonary trunk and its two branches, both venae cavae and the pulmonary
 *      veins - each starting inside the tissue it leaves, so nothing has a seam to float at.
 */

export function tri(p, a, b, c) {
  const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
  const bx = p[b * 3], by = p[b * 3 + 1], bz = p[b * 3 + 2];
  const cx = p[c * 3], cy = p[c * 3 + 1], cz = p[c * 3 + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return 0.5 * Math.hypot(nx, ny, nz);
}

/* triangles lying flat on one of the mesh's own bounding-box planes */
export function clipSheetMask(THREE, geometry, eps) {
  const pos = geometry.attributes.position;
  const idx = geometry.index ? geometry.index.array : null;
  const n = pos.count;
  const triCount = idx ? idx.length / 3 : n / 3;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const planes = [[0, bb.min.x], [0, bb.max.x], [1, bb.min.y], [1, bb.max.y], [2, bb.min.z], [2, bb.max.z]];
  const drop = new Uint8Array(triCount);
  const get = (i, ax) => (ax === 0 ? pos.getX(i) : ax === 1 ? pos.getY(i) : pos.getZ(i));
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    for (const [ax, val] of planes) {
      if (Math.abs(get(i0, ax) - val) < eps && Math.abs(get(i1, ax) - val) < eps && Math.abs(get(i2, ax) - val) < eps) { drop[t] = 1; break; }
    }
  }
  return drop;
}

/* welded connected components of a triangle soup, with the triangles that belong to each */
export function components(geometry) {
  const pos = geometry.attributes.position;
  const idx = geometry.index ? geometry.index.array : null;
  const n = pos.count;
  const triCount = idx ? idx.length / 3 : n / 3;
  const Q = 1e6;
  const vid = new Int32Array(n);
  const map = new Map();
  let next = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * Q)},${Math.round(pos.getY(i) * Q)},${Math.round(pos.getZ(i) * Q)}`;
    const hit = map.get(k);
    if (hit === undefined) { map.set(k, next); vid[i] = next; next += 1; } else vid[i] = hit;
  }
  const parent = new Int32Array(next);
  for (let i = 0; i < next; i++) parent[i] = i;
  const find = (x) => { let r = x; while (parent[r] !== r) r = parent[r]; while (parent[x] !== r) { const p = parent[x]; parent[x] = r; x = p; } return r; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  for (let t = 0; t < triCount; t++) {
    const a = vid[idx ? idx[t * 3] : t * 3], b = vid[idx ? idx[t * 3 + 1] : t * 3 + 1], c = vid[idx ? idx[t * 3 + 2] : t * 3 + 2];
    union(a, b); union(b, c);
  }
  const groups = new Map();
  for (let t = 0; t < triCount; t++) {
    const r = find(vid[idx ? idx[t * 3] : t * 3]);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(t);
  }
  const out = [];
  for (const tris of groups.values()) {
    let area = 0;
    const verts = new Set();
    for (const t of tris) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      area += tri(pos.array, i0, i1, i2);
      verts.add(i0); verts.add(i1); verts.add(i2);
    }
    let cx = 0, cy = 0, cz = 0;
    for (const i of verts) { cx += pos.getX(i); cy += pos.getY(i); cz += pos.getZ(i); }
    out.push({ tris, verts: [...verts], area, centre: [cx / verts.size, cy / verts.size, cz / verts.size] });
  }
  out.sort((a, b) => b.area - a.area);
  return out;
}

/* Flat panels. The exporter cut the atlas on the model's bounding box and left the cut
   surfaces in the mesh; clipSheetMask above catches only the ones that lie exactly on a box
   plane, and the rest travelled with the coronary copies - a panel of vena cava wall drawn on
   the muscle reads as a flat ribbon lying on the heart, and a cut face reads as a lid.
   A vessel is finely tessellated and narrow: even a wide coronary ribbon is two or three
   millimetres across. A cut face is a few big triangles several millimetres wide in both
   in-plane directions, with its own narrow slivers between them. So a triangle seeds a panel
   when it is big and wide, and the panel then takes the slivers that lie in its plane within a
   millimetre of it. Two passes only: a vessel that touches a panel edge creeps by a triangle,
   not up its length.
   Returns the positions in triList that are panel. */
export function flatSheetTris(geometry, triList, minArea, minWidth) {
  const pos = geometry.attributes.position;
  const idx = geometry.index ? geometry.index.array : null;
  const I = (t, k) => (idx ? idx[t * 3 + k] : t * 3 + k);
  const n = triList.length;
  const tri = new Array(n);
  for (let s = 0; s < n; s++) {
    const t = triList[s];
    const a = I(t, 0), b = I(t, 1), c = I(t, 2);
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const ux = pos.getX(b) - ax, uy = pos.getY(b) - ay, uz = pos.getZ(b) - az;
    const vx = pos.getX(c) - ax, vy = pos.getY(c) - ay, vz = pos.getZ(c) - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    const area = 0.5 * len;
    nx /= len; ny /= len; nz /= len;
    const cx = (ax + pos.getX(b) + pos.getX(c)) / 3;
    const cy = (ay + pos.getY(b) + pos.getY(c)) / 3;
    const cz = (az + pos.getZ(b) + pos.getZ(c)) / 3;
    tri[s] = { s, a, b, c, area, nx, ny, nz, d: nx * cx + ny * cy + nz * cz, cx, cy, cz, width: 0 };
  }
  const widthOf = (p) => {
    const ref = Math.abs(p.nx) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let px = p.ny * ref[2] - p.nz * ref[1], py = p.nz * ref[0] - p.nx * ref[2], pz = p.nx * ref[1] - p.ny * ref[0];
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const qx = p.ny * pz - p.nz * py, qy = p.nz * px - p.nx * pz, qz = p.nx * py - p.ny * px;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of [p.a, p.b, p.c]) {
      const X = pos.getX(v), Y = pos.getY(v), Z = pos.getZ(v);
      const pa = X * px + Y * py + Z * pz;
      const pb = X * qx + Y * qy + Z * qz;
      if (pa < a0) a0 = pa; if (pa > a1) a1 = pa;
      if (pb < b0) b0 = pb; if (pb > b1) b1 = pb;
    }
    return Math.min(a1 - a0, b1 - b0);
  };
  const drop = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    const p = tri[s];
    if (!p || p.area < minArea) continue;
    if (widthOf(p) < minWidth) continue;
    drop[s] = 1;
  }
  /* the panel's own slivers: in its plane, a millimetre from it, at least a sliver wide */
  const cosTol = Math.cos((15 * Math.PI) / 180);
  for (let pass = 0; pass < 3; pass++) {
    const seeds = [];
    for (let s = 0; s < n; s++) if (drop[s]) seeds.push(tri[s]);
    if (!seeds.length) break;
    let added = 0;
    for (let s = 0; s < n; s++) {
      const p = tri[s];
      if (!p || drop[s] || p.area < 0.0000015) continue;
      if (widthOf(p) < 0.0004) continue;
      for (const q of seeds) {
        const dot = Math.abs(p.nx * q.nx + p.ny * q.ny + p.nz * q.nz);
        if (dot < cosTol) continue;
        if (Math.abs(p.nx * q.cx + p.ny * q.cy + p.nz * q.cz - p.d) > 0.0012) continue;
        const dx = p.cx - q.cx, dy = p.cy - q.cy, dz = p.cz - q.cz;
        if (dx * dx + dy * dy + dz * dz > 0.00002) continue;
        drop[s] = 1; added += 1; break;
      }
    }
    if (!added) break;
  }
  const out = [];
  for (let s = 0; s < n; s++) if (drop[s]) out.push(s);
  return out;
}

/* sub-geometry from a list of triangle indices, keeping the source vertex buffer */
export function subGeometry(THREE, geometry, triList) {
  const pos = geometry.attributes.position;
  const idx = geometry.index ? geometry.index.array : null;
  const map = new Map();
  const outPos = [];
  const outIdx = [];
  for (const t of triList) {
    for (let k = 0; k < 3; k++) {
      const i = idx ? idx[t * 3 + k] : t * 3 + k;
      let j = map.get(i);
      if (j === undefined) {
        j = outPos.length / 3;
        map.set(i, j);
        outPos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      outIdx.push(j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  g.setIndex(outIdx);
  g.computeVertexNormals();
  return g;
}

/* the open boundary loops of a triangle soup, ordered, with their plane */
export function boundaryLoops(geometry, minVerts) {
  const pos = geometry.attributes.position;
  const idx = geometry.index ? geometry.index.array : null;
  const n = pos.count;
  const triCount = idx ? idx.length / 3 : n / 3;
  const Q = 1e6;
  const key = (i) => `${Math.round(pos.getX(i) * Q)},${Math.round(pos.getY(i) * Q)},${Math.round(pos.getZ(i) * Q)}`;
  const idOf = new Int32Array(n);
  const rep = [];
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = key(i);
    let j = seen.get(k);
    if (j === undefined) { j = rep.length; seen.set(k, j); rep.push([pos.getX(i), pos.getY(i), pos.getZ(i)]); }
    idOf[i] = j;
  }
  const edges = new Map();
  for (let t = 0; t < triCount; t++) {
    const a = idOf[idx ? idx[t * 3] : t * 3], b = idOf[idx ? idx[t * 3 + 1] : t * 3 + 1], c = idOf[idx ? idx[t * 3 + 2] : t * 3 + 2];
    for (const [x, y] of [[a, b], [b, c], [c, a]]) {
      if (x === y) continue;
      const k = x < y ? `${x}:${y}` : `${y}:${x}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  const adj = new Map();
  for (const [k, c] of edges) {
    if (c !== 1) continue;
    const [x, y] = k.split(':').map(Number);
    if (!adj.has(x)) adj.set(x, []);
    if (!adj.has(y)) adj.set(y, []);
    adj.get(x).push(y);
    adj.get(y).push(x);
  }
  const used = new Set();
  const loops = [];
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const loop = [];
    let prev = -1;
    let cur = start;
    while (cur !== undefined && !used.has(cur)) {
      used.add(cur);
      loop.push(cur);
      const nb = adj.get(cur) || [];
      let nxt = -1;
      for (const w of nb) if (w !== prev && !used.has(w)) { nxt = w; break; }
      if (nxt === -1) break;
      prev = cur;
      cur = nxt;
    }
    if (loop.length < minVerts) continue;
    const pts = loop.map((i) => rep[i]);
    let c = [0, 0, 0];
    for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
    c = c.map((x) => x / pts.length);
    let r = 0;
    for (const p of pts) r += Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    loops.push({ pts, centre: c, radius: r / pts.length });
  }
  loops.sort((a, b) => b.pts.length - a.pts.length);
  return loops;
}

/* ---- path + loft ---- */
function catmullRom(pts, samples) {
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  const segs = P.length - 3;
  for (let i = 0; i < samples; i++) {
    const u = (i / (samples - 1)) * segs;
    const s = Math.min(Math.floor(u), segs - 1);
    const t = u - s;
    const p0 = P[s], p1 = P[s + 1], p2 = P[s + 2], p3 = P[s + 3];
    const t2 = t * t, t3 = t2 * t;
    out.push([0, 1, 2].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
  }
  return out;
}
function tangents(path) {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...t) || 1;
    return [t[0] / l, t[1] / l, t[2] / l];
  });
}
function frames(path) {
  const T = tangents(path);
  const up = [0, 1, 0];
  let n0 = cross(up, T[0]);
  if (Math.hypot(...n0) < 1e-6) n0 = cross([1, 0, 0], T[0]);
  n0 = norm(n0);
  const out = [{ t: T[0], n: n0, b: norm(cross(T[0], n0)) }];
  for (let i = 1; i < path.length; i++) {
    const prev = out[i - 1];
    // rotate the previous normal onto the new tangent (parallel transport)
    const axis = cross(prev.t, T[i]);
    const sin = Math.hypot(...axis);
    let n = prev.n;
    if (sin > 1e-9) {
      const ang = Math.atan2(sin, dot(prev.t, T[i]));
      n = rotate(prev.n, norm(axis), ang);
    }
    n = norm(sub(n, scale(T[i], dot(n, T[i]))));
    out.push({ t: T[i], n, b: norm(cross(T[i], n)) });
  }
  return out;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rotate = (v, axis, ang) => {
  const c = Math.cos(ang), s = Math.sin(ang);
  const k = axis;
  const kv = cross(k, v);
  const kd = dot(k, v);
  return [
    v[0] * c + kv[0] * s + k[0] * kd * (1 - c),
    v[1] * c + kv[1] * s + k[1] * kd * (1 - c),
    v[2] * c + kv[2] * s + k[2] * kd * (1 - c),
  ];
};

/* loft a list of rings (equal length) into a triangle soup; optional flat lids */
export function loft(rings, capStart, capEnd) {
  const N = rings[0].length;
  const pos = [];
  const idx = [];
  for (const ring of rings) for (const p of ring) pos.push(p[0], p[1], p[2]);
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < N; i++) {
      const a = r * N + i;
      const b = r * N + ((i + 1) % N);
      const c = (r + 1) * N + i;
      const d = (r + 1) * N + ((i + 1) % N);
      idx.push(a, c, b, b, c, d);
    }
  }
  const lid = (ringIndex, flip) => {
    const base = ringIndex * N;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < N; i++) { cx += pos[(base + i) * 3]; cy += pos[(base + i) * 3 + 1]; cz += pos[(base + i) * 3 + 2]; }
    const c = pos.length / 3;
    pos.push(cx / N, cy / N, cz / N);
    for (let i = 0; i < N; i++) {
      const a = base + i, b = base + ((i + 1) % N);
      if (flip) idx.push(c, b, a); else idx.push(c, a, b);
    }
  };
  if (capStart) lid(0, true);
  if (capEnd) lid(rings.length - 1, false);
  return { pos, idx };
}

/* resample a control polygon into a smooth path with a radius at each sample */
function smoothPath(points, radii, step = 0.0035) {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(...sub(points[i], points[i - 1]));
  const samples = Math.max(12, Math.min(72, Math.ceil(len / (step || 0.0035)) + 1));
  const P = catmullRom(points, samples);
  // radii are given at the control points: map each sample back onto that sequence
  const R = P.map((_, i) => {
    const u = (i / (samples - 1)) * (radii.length - 1);
    const k = Math.min(Math.floor(u), radii.length - 2);
    const t = u - k;
    return radii[k] * (1 - t) + radii[k + 1] * t;
  });
  return { P, R };
}

/* a circular tube along a path with a radius profile */
export function tube(path, radii, sides, capStart = false, capEnd = true) {
  const { P, R } = smoothPath(path, radii);
  const F = frames(P);
  const rings = P.map((p, i) => {
    const { n, b } = F[i];
    const r = R[i];
    const ring = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      ring.push([
        p[0] + (n[0] * Math.cos(a) + b[0] * Math.sin(a)) * r,
        p[1] + (n[1] * Math.cos(a) + b[1] * Math.sin(a)) * r,
        p[2] + (n[2] * Math.cos(a) + b[2] * Math.sin(a)) * r,
      ]);
    }
    return ring;
  });
  return loft(rings, capStart, capEnd);
}

/* continue a tube from an existing open rim, so the two share vertices exactly */
export function continueFromRim(rim, path, radii) {
  const N = rim.length;
  let c = [0, 0, 0];
  for (const p of rim) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  c = c.map((x) => x / N);
  let r = 0;
  for (const p of rim) r += Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
  r /= N;
  const { P, R } = smoothPath(path, radii);
  const F = frames(P);
  const first = F[0];
  const local = rim.map((p) => {
    const d = sub(p, c);
    return [dot(d, first.n), dot(d, first.b)];
  });
  const rings = P.map((p, i) => {
    const { n, b } = F[i];
    const s = R[i] / r;
    return local.map(([x, y]) => [
      p[0] + (n[0] * x + b[0] * y) * s,
      p[1] + (n[1] * x + b[1] * y) * s,
      p[2] + (n[2] * x + b[2] * y) * s,
    ]);
  });
  rings[0] = rim.map((p) => [p[0], p[1], p[2]]);
  return loft(rings, false, true);
}

/* a domed lid over an open rim, so a cut chamber is closed rather than left as a hole */
export function capLoop(pts, bulge, awayFrom) {
  const N = pts.length;
  let c = [0, 0, 0];
  for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  c = c.map((x) => x / N);
  let n = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  n = norm(n);
  if (awayFrom && dot(n, sub(c, awayFrom)) < 0) n = scale(n, -1);
  const inset = pts.map((p) => [
    c[0] + (p[0] - c[0]) * 0.58 + n[0] * bulge * 0.62,
    c[1] + (p[1] - c[1]) * 0.58 + n[1] * bulge * 0.62,
    c[2] + (p[2] - c[2]) * 0.58 + n[2] * bulge * 0.62,
  ]);
  const apex = [c[0] + n[0] * bulge, c[1] + n[1] * bulge, c[2] + n[2] * bulge];
  const pos = [];
  const idx = [];
  for (const p of pts) pos.push(p[0], p[1], p[2]);
  for (const p of inset) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i < N; i++) {
    const a = i, b = (i + 1) % N, cc = N + i, d = N + ((i + 1) % N);
    idx.push(a, cc, b, b, cc, d);
  }
  const ap = pos.length / 3;
  pos.push(apex[0], apex[1], apex[2]);
  for (let i = 0; i < N; i++) idx.push(N + i, ap, N + ((i + 1) % N));
  return { pos, idx };
}

/* points of a mesh lying in a horizontal band, and their convex hull in x/z */
export function planeHull(geometry, y, tol) {
  const pos = geometry.attributes.position;
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getY(i) - y) <= tol) pts.push([pos.getX(i), pos.getZ(i)]);
  }
  if (pts.length < 6) return null;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/* The direction a vessel leaves the tissue, from its first path segment. The beat widens a
   vessel across this axis and never along it, so the length it was built at is the length it
   keeps through the cycle - which is the whole point of not scaling it about the model. */
const axisOf = (path) => norm([path[1][0] - path[0][0], path[1][1] - path[0][1], path[1][2] - path[0][2]]);

export function prepareHeart(model: any) {
  const byName = new Map();
  model.traverse((o) => { if (o.isMesh) byName.set(o.name, o); });
  const report: any = { dropped: {}, built: {} };

  /* the triangle list without the positions flatSheetTris named */
  const keepTris = (triList, dropPositions) => {
    if (!dropPositions.length) return triList;
    const gone = new Uint8Array(triList.length);
    for (const i of dropPositions) gone[i] = 1;
    return triList.filter((_, i) => !gone[i]);
  };
  const setTris = (m, triList, src = null) => { m.geometry = subGeometry(THREE, src || m.geometry, triList); return m.geometry; };
  const stripSheets = (m, eps) => {
    const g = m.geometry;
    const drop = clipSheetMask(THREE, g, eps);
    const idx = g.index ? g.index.array : null;
    const triCount = idx ? idx.length / 3 : g.attributes.position.count / 3;
    const keep = [];
    for (let t = 0; t < triCount; t++) if (!drop[t]) keep.push(t);
    report.dropped[m.name] = { sheets: triCount - keep.length };
    if (keep.length !== triCount) setTris(m, keep);
  };

  const aorta = byName.get('ascending-aorta');
  stripSheets(aorta, 0.0008);
  const aortaComps = components(aorta.geometry);
  const aortaCoronaryTris = [];
  let floatersAorta = 0;
  for (const c of aortaComps.slice(1)) {
    /* the pieces above the cut are counted for the report but still travel with the tree: the
       proximal coronary stems come off the aortic root, which is above y = 12 mm, so a filter on
       height threw away the left main and the first centimetre of the left anterior descending
       along with the true fragments */
    if (c.centre[1] > 0.012) floatersAorta += c.tris.length;
    aortaCoronaryTris.push(...c.tris);
  }
  report.dropped['ascending-aorta'].floaters = floatersAorta;
  const aortaPanels = flatSheetTris(aorta.geometry, aortaCoronaryTris, 0.000008, 0.004);
  report.dropped['ascending-aorta'].panels = aortaPanels.length;
  const aortaTubeGeom = subGeometry(THREE, aorta.geometry, aortaComps[0].tris);
  const aortaCoronaryGeom = subGeometry(THREE, aorta.geometry, keepTris(aortaCoronaryTris, aortaPanels));
  const aortaColour = aorta.material.color.clone();

  const rim = boundaryLoops(aortaTubeGeom, 8)[0];
  report.built.aortaRim = { verts: rim.pts.length, centre: rim.centre.map((x) => +x.toFixed(4)), radius: +rim.radius.toFixed(4) };

  const svcMesh = byName.get('superior-vena-cava');
  stripSheets(svcMesh, 0.0008);
  const veinTris = [];
  let floatersVein = 0;
  for (const c of components(svcMesh.geometry)) {
    if (c.centre[1] > 0.012) floatersVein += c.tris.length;
    veinTris.push(...c.tris);
  }
  report.dropped['superior-vena-cava'].floaters = floatersVein;
  const veinPanels = flatSheetTris(svcMesh.geometry, veinTris, 0.000008, 0.004);
  report.dropped['superior-vena-cava'].panels = veinPanels.length;
  const veinCoronaryGeom = subGeometry(THREE, svcMesh.geometry, keepTris(veinTris, veinPanels));
  const veinColour = svcMesh.material.color.clone();

  const pulmMesh = byName.get('pulmonary-trunk');
  const pulmColour = pulmMesh.material.color.clone();
  pulmMesh.visible = false;
  /* The ascending aorta and the superior vena cava are rebuilt below from their own cut rims, and
     their coronary trees are re-emitted as separate meshes on the muscle pivot. Left visible, each
     original draws a second copy of the same surface on the vessel pivot, at the same depth: the
     copy the eye sees is whichever wins the depth test, so the tree that is on screen belongs to
     the rig that is not carrying the wall. Hiding the originals leaves one copy of each surface. */
  aorta.visible = false;
  svcMesh.visible = false;
  report.dropped['pulmonary-trunk'] = { whole: (pulmMesh.geometry.index ? pulmMesh.geometry.index.count : pulmMesh.geometry.attributes.position.count) / 3 };

  // the right atrial sleeve is the specimen's one big opening: lid it at its own cut plane
  const raMesh = byName.get('right-atrium-wall');
  stripSheets(raMesh, 0.0008);
  const raCaps = [];
  report.built['right-atrium-caps'] = [];
  for (const [y, bulge] of [[0.0522, 0.005], [-0.0431, -0.0035]]) {
    const hull = planeHull(raMesh.geometry, y, 0.0018);
    if (!hull) continue;
    const ring = hull.map(([x, z]) => [x, y, z]);
    // a dome over the cut: rim, an inset ring lifted toward the apex, then the apex
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
    const cz = ring.reduce((a, p) => a + p[2], 0) / ring.length;
    const inset = ring.map((p) => [cx + (p[0] - cx) * 0.55, y + bulge * 0.6, cz + (p[2] - cz) * 0.55]);
    const cap = loft([ring, inset], false, false);
    // fan the inset ring to the apex
    const N = inset.length;
    const apex = cap.pos.length / 3;
    cap.pos.push(cx, y + bulge, cz);
    for (let i = 0; i < N; i++) cap.idx.push(ring.length + i, apex, ring.length + ((i + 1) % N));
    raCaps.push(cap);
    const xs = ring.map((p) => p[0]); const zs = ring.map((p) => p[2]);
    report.built['right-atrium-caps'].push({ y, hull: hull.length, cx: +cx.toFixed(4), cz: +cz.toFixed(4),
      ext: [+(Math.max(...xs) - Math.min(...xs)).toFixed(4), +(Math.max(...zs) - Math.min(...zs)).toFixed(4)] });
  }

  const C = rim.centre;
  const R0 = rim.radius;
  /* One aorta: the ascending tube, the arch and the descending thoracic aorta are a single vessel,
     so they are built as one continuous tube that starts on the ascending aorta's own cut rim and
     shares its vertices. Built as an arch plus a separate descending tube, the two butted together
     in mid-air with a cap facing the camera and a step in the wall of the artery at the join. */
  const archPath = [
    C,
    add(C, [0.0015, 0.006, -0.001]),
    add(C, [0.008, 0.0105, -0.006]),
    add(C, [0.017, 0.0115, -0.012]),
    add(C, [0.025, 0.008, -0.018]),
    add(C, [0.029, 0.000, -0.022]),
    add(C, [0.029, -0.014, -0.024]),
    add(C, [0.027, -0.028, -0.024]),
    add(C, [0.0289, -0.0427, -0.0342]),
    add(C, [0.0296, -0.0547, -0.0402]),
    add(C, [0.0302, -0.0667, -0.0452]),
  ];
  /* the calibre holds through the arch and only eases down the descending segment: 0.78 of the
     root by the far end was a 22% taper, which is a pipe, not an artery */
  const archRadii = [R0, R0 * 0.99, R0 * 0.95, R0 * 0.90, R0 * 0.86, R0 * 0.85, R0 * 0.84, R0 * 0.84, R0 * 0.83, R0 * 0.82, R0 * 0.80];
  const arch = continueFromRim(rim.pts, archPath, archRadii);

  /* The arch gives off three branches. They are not built here: at this framing the arch apex is
     the top of the model's bounding box, so any branch long enough to leave the arch's own surface
     raises the box and shrinks the specimen at every breakpoint. Three stubs that stay inside the
     arch were worse than none, so the arch is left as a clean arch. */

  /* Pulmonary trunk and left pulmonary artery are one tube, as they are one vessel: the trunk
     curves back and to the left and the left artery carries the curve on behind the left atrium.
     As three separate tubes the bifurcation was an open-topped cylinder with two pipes pushed into
     it, and the left artery stopped in mid-air above the atrium, cut face to the camera. */
  const ptPath = [
    [0.008, 0.014, 0.026],
    [0.008, 0.026, 0.026],
    [0.006, 0.038, 0.022],
    [0.004, 0.046, 0.016],
    [0.002, 0.050, 0.010],
    [0.005, 0.0512, 0.0055],
    [0.011, 0.0505, -0.0015],
    [0.019, 0.047, -0.009],
    [0.027, 0.042, -0.019],
    [0.032, 0.036, -0.028],
  ];
  const ptRadii = [0.0098, 0.0098, 0.0094, 0.0090, 0.0088, 0.0083, 0.0076, 0.0069, 0.0064, 0.0058];
  const pulmTrunk = tube(ptPath, ptRadii, 16, false, true);
  const B = ptPath[3];
  /* The right pulmonary artery leaves the trunk below the bifurcation, passes behind the ascending
     aorta and the superior vena cava, and ends inside the atrial silhouette rather than in the air. */
  const rpaPath = [B, [-0.006, 0.047, 0.004], [-0.015, 0.045, -0.008], [-0.024, 0.042, -0.019], [-0.030, 0.039, -0.026]];
  const rpa = tube(rpaPath, [0.0074, 0.0068, 0.0062, 0.0057, 0.0052], 12, false, true);

  /* The superior vena cava was 41 mm of tube entirely inside the atrial sleeve, its top 5 mm short
     of the atrium's own roof: the specimen had no superior vena cava in the silhouette at all. It
     now rises through the roof opening and stands beside the ascending aorta, cut at the level of
     the arch's shoulder, which is where a specimen is cut. */
  const svcPath = [
    [-0.030, 0.008, -0.004],
    [-0.031, 0.026, -0.007],
    [-0.032, 0.040, -0.010],
    [-0.033, 0.054, -0.013],
    [-0.034, 0.066, -0.016],
    [-0.0345, 0.072, -0.018],
  ];
  const svc = tube(svcPath, [0.0084, 0.0082, 0.0080, 0.0078, 0.0076, 0.0074], 14, false, true);
  /* the inferior vena cava starts inside the atrial cavity and leaves through the atrial floor, so
     its proximal end is seated in the wall instead of stopping 2 mm outside it */
  const ivcPath = [[-0.030, -0.008, -0.004], [-0.029, -0.028, -0.007], [-0.028, -0.040, -0.010], [-0.027, -0.047, -0.012]];
  const ivc = tube(ivcPath, [0.0086, 0.0084, 0.0081, 0.0078], 14, false, true);
  const lspvPath = [[0.014, 0.030, -0.024], [0.022, 0.031, -0.030], [0.029, 0.030, -0.035]];
  const lspv = tube(lspvPath, [0.0052, 0.0049, 0.0046], 10, false, true);
  const lipvPath = [[0.014, 0.018, -0.026], [0.022, 0.016, -0.032], [0.029, 0.014, -0.037]];
  const lipv = tube(lipvPath, [0.0048, 0.0045, 0.0042], 10, false, true);

  const geom = (t, name) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
    g.setIndex(t.idx);
    g.computeVertexNormals();
    g.name = name;
    report.built[name] = { verts: t.pos.length / 3, tris: t.idx.length / 3 };
    return g;
  };
  const mergeCaps = (caps) => {
    const pos = [];
    const idx = [];
    for (const c of caps) {
      const off = pos.length / 3;
      for (const v of c.pos) pos.push(v);
      for (const i of c.idx) idx.push(i + off);
    }
    return { pos, idx };
  };

  return {
    report,
    coronaries: [
      { geometry: aortaCoronaryGeom, colour: aortaColour, source: 'ascending-aorta' },
      { geometry: veinCoronaryGeom, colour: veinColour, source: 'superior-vena-cava' },
    ],
    aortaTube: { geometry: aortaTubeGeom, colour: aortaColour },
    raCap: { geometry: geom(mergeCaps(raCaps), 'right-atrium-cap'), colour: byName.get('right-atrium-wall').material.color.clone() },
    vessels: [
      { name: 'aorta', kind: 'artery', chamber: 'ventricle', anchor: C, axis: axisOf(archPath), geometry: geom(arch, 'aorta') },
      { name: 'pulmonary-trunk-2', kind: 'pulmonary', chamber: 'ventricle', anchor: [0.008, 0.020, 0.026], axis: axisOf(ptPath), geometry: geom(pulmTrunk, 'pulmonary-trunk-2') },
      { name: 'right-pulmonary-artery', kind: 'pulmonary', chamber: 'ventricle', anchor: B, axis: axisOf(rpaPath), geometry: geom(rpa, 'right-pulmonary-artery') },
      { name: 'superior-vena-cava-2', kind: 'vein', chamber: 'right-atrium', anchor: svcPath[0], axis: axisOf(svcPath), geometry: geom(svc, 'superior-vena-cava-2') },
      { name: 'inferior-vena-cava', kind: 'vein', chamber: 'right-atrium', anchor: ivcPath[0], axis: axisOf(ivcPath), geometry: geom(ivc, 'inferior-vena-cava') },
      { name: 'left-superior-pulmonary-vein', kind: 'vein', chamber: 'left-atrium', anchor: lspvPath[0], axis: axisOf(lspvPath), geometry: geom(lspv, 'left-superior-pulmonary-vein') },
      { name: 'left-inferior-pulmonary-vein', kind: 'vein', chamber: 'left-atrium', anchor: lipvPath[0], axis: axisOf(lipvPath), geometry: geom(lipv, 'left-inferior-pulmonary-vein') },
    ],
  };
}
