// Kociemba two-phase Rubik's Cube solver, written from scratch for
// rubiks-cube-solver-01-run-20261129. Deterministic: searches count nodes,
// never the clock. Node 22 stdlib only.
//
// Coordinates (own layout, standard Kociemba scheme):
//   phase 1: twist (3^7), flip (2^11), slice (C(12,4) positions of the
//            FR/FL/BL/BR edges), pruned by sliceTwist / sliceFlip tables.
//   phase 2: corner permutation (8!), UD-edge permutation (8!), slice-edge
//            permutation (4!), pruned by cornerSlice / edgeSlice tables.
// Moves are numbered face*3+power, faces U R F D L B, power 0/1/2 =
// quarter / half / counter-quarter. Phase 2 moves: U U2 U' R2 F2 D D2 D' L2 B2.

const FACES = 'URFDLB';

// The six face turns as cubie permutations and orientation changes
// (the standard Kociemba definitions, as the kit's subject model states).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

const MOVE_NAMES = [];
for (let f = 0; f < 6; f++) for (const p of ['', '2', "'"]) MOVE_NAMES.push(FACES[f] + p);
/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move of face `last` (6 = start): no face twice
 *  running, opposite faces only in the order U D, R L, F B. */
function nextFaces(last) {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6) { out.push(face); continue; }
    if (face === last) continue;
    if (last >= 3 && face === last - 3) continue;
    out.push(face);
  }
  return out;
}
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (const face of nextFaces(last)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return out;
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  MOVES2.filter((m) => {
    const face = (m / 3) | 0;
    if (last === 6) return true;
    if (face === last) return false;
    if (last >= 3 && face === last - 3) return false;
    return true;
  }));

// ---------------------------------------------------------------- cube
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function newCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
           ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
/** Apply one face turn (face 0..5) once, in place. */
function applyFace(c, face) {
  const m = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[i] = c.cp[m.cp[i]]; co[i] = (c.co[m.cp[i]] + m.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[i] = c.ep[m.ep[i]]; eo[i] = (c.eo[m.ep[i]] + m.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
/** Apply move number m (face*3+power) in place. */
function applyMove(c, m) {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyFace(c, face);
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = newCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ---------------------------------------------------------------- combinatorics
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function Cnk(n, k) {
  if (k < 0 || k > n || n < 0) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) { s *= (n - i); s /= (i + 1); }
  return Math.round(s);
}
/** Lehmer-code rank of a permutation of 0..n-1. */
function permRank(p) {
  const n = p.length;
  let r = 0;
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) k++;
    r += k * FACT[n - 1 - i];
  }
  return r;
}
/** Inverse Lehmer code: permutation of 0..n-1 with rank r. */
function permUnrank(r, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = Math.floor(r / f);
    r -= k * f;
    out[i] = avail.splice(k, 1)[0];
  }
  return out;
}

// ---------------------------------------------------------------- coordinates
const getTwist = (c) => { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + c.co[i]; return v; };
const getFlip = (c) => { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i]; return v; };
/** Positions of the 4 slice edges (8..11) among the 12 slots, ranked so the
 *  solved cube is 0 (494 minus the plain combination rank). */
function getSlice(c) {
  const pos = [];
  for (let j = 0; j < 12; j++) if (c.ep[j] >= 8) pos.push(j);
  return 494 - (Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4));
}
/** Permutation of the 4 slice edges within the 4 slice slots. */
function getSlicePerm(c) {
  const p = [];
  for (let j = 0; j < 12; j++) if (c.ep[j] >= 8) p.push(c.ep[j] - 8);
  return permRank(p);
}
/** Corner permutation, factorial rank of cp[0..7]. */
const getCP = (c) => permRank(c.cp);
/** UD-edge permutation: edges 0..7 as they sit in slots 0..7 (phase 2 only). */
function getEP(c) {
  const p = [];
  for (let j = 0; j < 8; j++) p.push(c.ep[j]);
  return permRank(p);
}

function setTwist(c, idx) {
  let parity = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = idx % 3; idx = (idx / 3) | 0; parity += c.co[i]; }
  c.co[7] = (3 - (parity % 3)) % 3;
}
function setFlip(c, idx) {
  let parity = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = idx % 2; idx = (idx / 2) | 0; parity += c.eo[i]; }
  c.eo[11] = (2 - (parity % 2)) % 2;
}
function setSlice(c, idx) {
  // find the 4 positions, largest first (rank is 494 - idx)
  const pos = new Array(4);
  let r = 494 - idx;
  for (let k = 3; k >= 0; k--) {
    let n = k;
    while (Cnk(n + 1, k + 1) <= r) n++;
    pos[k] = n;
    r -= Cnk(n, k + 1);
  }
  const others = [0, 1, 2, 3, 4, 5, 6, 7];
  let oi = 0;
  for (let j = 0; j < 12; j++) {
    if (pos.includes(j)) c.ep[j] = 8 + pos.indexOf(j);
    else c.ep[j] = others[oi++];
    c.eo[j] = 0;
  }
}
function setSlicePerm(c, idx) {
  const p = permUnrank(idx, 4, new Array(4));
  const slots = [];
  for (let j = 0; j < 12; j++) if (c.ep[j] >= 8) slots.push(j);
  // slots are the 4 slice slots in order; place permuted edges there
  for (let k = 0; k < 4; k++) c.ep[slots[k]] = 8 + p[k];
}
function setCP(c, idx) { permUnrank(idx, 8, c.cp); c.co.fill(0); }
function setEP(c, idx) {
  const p = permUnrank(idx, 8, new Array(8));
  for (let j = 0; j < 8; j++) c.ep[j] = p[j];
  c.eo.fill(0);
}

// ---------------------------------------------------------------- tables
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CP = 40320, N_SP = 24;
const T = {};

function buildMoveTables() {
  const cube = newCube();
  T.twist = new Int32Array(N_TWIST * 18);
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(cube, i);
    for (let m = 0; m < 18; m++) {
      applyMove(cube, m);
      T.twist[i * 18 + m] = getTwist(cube);
      // undo: apply the inverse move (m with power flipped: 0<->2, 1 stays)
      const face = (m / 3) | 0, p = m % 3;
      applyMove(cube, face * 3 + (p === 1 ? 1 : 2 - p));
    }
  }
  T.flip = new Int32Array(N_FLIP * 18);
  for (let i = 0; i < N_FLIP; i++) {
    setFlip(cube, i);
    for (let m = 0; m < 18; m++) {
      applyMove(cube, m);
      T.flip[i * 18 + m] = getFlip(cube);
      const face = (m / 3) | 0, p = m % 3;
      applyMove(cube, face * 3 + (p === 1 ? 1 : 2 - p));
    }
  }
  T.slice = new Int32Array(N_SLICE * 18);
  for (let i = 0; i < N_SLICE; i++) {
    const c2 = newCube();
    setSlice(c2, i);
    for (let m = 0; m < 18; m++) {
      const c3 = cloneCube(c2);
      applyMove(c3, m);
      T.slice[i * 18 + m] = getSlice(c3);
    }
  }
  // phase-2 move tables (10 moves only)
  T.cp2 = new Int32Array(N_CP * 10);
  for (let i = 0; i < N_CP; i++) {
    const c2 = newCube();
    setCP(c2, i);
    for (let k = 0; k < 10; k++) {
      const c3 = cloneCube(c2);
      applyMove(c3, MOVES2[k]);
      T.cp2[i * 10 + k] = getCP(c3);
    }
  }
  T.ep2 = new Int32Array(N_CP * 10);
  for (let i = 0; i < N_CP; i++) {
    const c2 = newCube();
    setEP(c2, i);
    for (let k = 0; k < 10; k++) {
      const c3 = cloneCube(c2);
      applyMove(c3, MOVES2[k]);
      T.ep2[i * 10 + k] = getEP(c3);
    }
  }
  T.sp2 = new Int32Array(N_SP * 10);
  for (let i = 0; i < N_SP; i++) {
    const c2 = newCube();
    setSlicePerm(c2, i);
    for (let k = 0; k < 10; k++) {
      const c3 = cloneCube(c2);
      applyMove(c3, MOVES2[k]);
      T.sp2[i * 10 + k] = getSlicePerm(c3);
    }
  }
}

/** BFS pruning table over `size` states from 0, transitions via next(i, m). */
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = [0];
  let head = 0;
  while (head < queue.length) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (let k = 0; k < moves.length; k++) {
      const j = next(i, moves[k]);
      if (table[j] === 255) { table[j] = d; queue.push(j); }
    }
  }
  return table;
}

function buildPruningTables() {
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  const idx10 = Array.from({ length: 10 }, (_, k) => k);
  T.sliceTwist = pruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return T.twist[twist * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  });
  T.sliceFlip = pruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return T.flip[flip * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  });
  T.cornerSlice = pruningTable(N_CP * N_SP, idx10, (i, k) => {
    const sp = i % N_SP;
    const cp = (i / N_SP) | 0;
    return T.cp2[cp * 10 + k] * N_SP + T.sp2[sp * 10 + k];
  });
  T.edgeSlice = pruningTable(N_CP * N_SP, idx10, (i, k) => {
    const sp = i % N_SP;
    const ep = (i / N_SP) | 0;
    return T.ep2[ep * 10 + k] * N_SP + T.sp2[sp * 10 + k];
  });
}

export function initTables() {
  if (T.ready) return;
  buildMoveTables();
  buildPruningTables();
  T.ready = true;
}

// ---------------------------------------------------------------- search
/**
 * Shortest solution of `cube` found within `nodes` search nodes (counted,
 * never the clock). {moves: number[]|null, nodes}. With `first`, stops at
 * the first solution of at most maxLength moves.
 */
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = getFlip(cube);
  const twist0 = getTwist(cube);
  const slice0 = getSlice(cube);
  const startCube = cloneCube(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[flip * N_SLICE + slice], T.sliceTwist[twist * N_SLICE + slice]);
  const dist2 = (cp, ep, sp) =>
    Math.max(T.cornerSlice[cp * N_SP + sp], T.edgeSlice[ep * N_SP + sp]);

  function phase2(depth, togo, cp, ep, sp, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(cp, ep, sp) === 0;
    if (dist2(cp, ep, sp) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const ki = MOVES2.indexOf(m);
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.cp2[cp * 10 + ki], T.ep2[ep * 10 + ki], T.sp2[sp * 10 + ki], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    const c = cloneCube(startCube);
    for (let i = 0; i < d1; i++) applyMove(c, path[i]);
    const cp = getCP(c), ep = getEP(c), sp = getSlicePerm(c);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(cp, ep, sp);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, cp, ep, sp, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], T.slice[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

export { newCube, cloneCube, applyMove, applyFace, isSolved, fromFacelets, toFacelets, getTwist, getFlip, getSlice, getSlicePerm, getCP, getEP, setTwist, setFlip, setSlice, setSlicePerm, setCP, setEP, MOVE_NAMES, MOVES2, T };

// ---------------------------------------------------------------- driver
// Reads /input/<id>/cube.txt (or MAKEFUN_INPUT_DIR), writes
// /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR). One fixed node budget
// per cube: the search counts nodes, never the clock, so two executions
// write identical bytes. 50M nodes a cube runs in ~28 s on one CPU here,
// inside the 60 s wall; the first solution of at most 22 moves needs at
// most ~1.2M nodes on the practice set, so the fallback below never fires
// at this budget — it is a safety net only.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODES_PER_CUBE = 50000000;

initTables();
for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let { moves } = solve(cube, { maxLength: 22, nodes: NODES_PER_CUBE });
  if (moves === null) {
    ({ moves } = solve(cube, { maxLength: 22, first: true, nodes: 5000000 }));
  }
  if (moves === null) throw new Error(`${id}: no solution within budget`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
