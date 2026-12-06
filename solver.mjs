// An original two-phase (Kociemba-style) Rubik's cube solver, written for the
// make.fun rubiks-cube-solver bounty. No third-party solver code: the cubie
// model and the 18 face turns are derived below from 3D geometry, and every
// coordinate, move table and pruning table is generated at startup.
//
// Method: phase 1 drives the cube into the subgroup <U, D, R2, F2, L2, B2>
// (corner/edge orientation solved, the four slice edges in the slice);
// phase 2 finishes inside that subgroup. Instead of stopping at the first
// solution, phase-1 solutions are enumerated at increasing depth and phase 2
// is solved for each, keeping the shortest total, until a fixed node budget
// (never a clock, so output is deterministic) is spent. The budget is shared
// across six views of the cube: whole-cube rotations putting each of the
// three axes (+y, +x, +z) on the U/D axis, each also inverted, searched in
// ascending phase-1 distance order.
//
// Facelet strings use the standard Kociemba order (faces U, R, F, D, L, B,
// nine facelets each, row by row as seen from outside, U up for R/F/L/B, F at
// the bottom of U's picture and at the top of D's). Moves are face letters
// with optional 2 or ' suffix, half-turn metric.

export const FACES = 'URFDLB';

// ---------------------------------------------------------------- geometry
// Face normals and the "up" direction of each face's picture, in a right
// handed frame: R = +x, U = +y, F = +z.
const NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const PIC_UP = [[0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const PIC_RIGHT = PIC_UP.map((v, f) => cross(v, NORMAL[f]));

// Corner positions URF UFL ULB UBR DFR DLF DBL DRB; for each, the faces of its
// stickers in cyclic order starting with the U/D face. A corner cubie is
// named by its home position, its sticker colours are that position's faces,
// and its orientation is the slot holding its U/D-coloured sticker.
const CORNER_POS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
const CORNER_FACES = [[0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1], [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5]];
// Edge positions UR UF UL UB DR DF DL DB FR FL BL BR, same convention (the
// first face is the U/D face for the eight UD edges, the F/B face for the
// four slice edges FR FL BL BR).
const EDGE_POS = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
const EDGE_FACES = [[0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2], [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1]];

function faceletIndex(pos, face) {
  const col = dot(pos, PIC_RIGHT[face]) + 1;
  const row = 1 - dot(pos, PIC_UP[face]);
  return face * 9 + row * 3 + col;
}
const CORNER_FACELET = CORNER_POS.map((pos, i) => CORNER_FACES[i].map((f) => faceletIndex(pos, f)));
const EDGE_FACELET = EDGE_POS.map((pos, i) => EDGE_FACES[i].map((f) => faceletIndex(pos, f)));

/** Cubie state {cp, co, ep, eo} from a 54-letter facelet string, or null. */
export function parseFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  const col = [...s].map((ch) => FACES.indexOf(ch));
  for (let f = 0; f < 6; f++) if (col[f * 9 + 4] !== f) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    const st = CORNER_FACELET[i].map((ix) => col[ix]);
    let ori = st.findIndex((c) => c === 0 || c === 3);
    if (ori < 0) return null;
    const j = CORNER_FACES.findIndex((cf) => cf[0] === st[ori] && cf[1] === st[(ori + 1) % 3] && cf[2] === st[(ori + 2) % 3]);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = col[EDGE_FACELET[i][0]], b = col[EDGE_FACELET[i][1]];
    let j = EDGE_FACES.findIndex((ef) => ef[0] === a && ef[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_FACES.findIndex((ef) => ef[0] === b && ef[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

export function toFacelets(c) {
  const out = new Array(54);
  for (let f = 0; f < 6; f++) out[f * 9 + 4] = FACES[f];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = FACES[CORNER_FACES[c.cp[i]][n]];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = FACES[EDGE_FACES[c.ep[i]][n]];
  return out.join('');
}

const solvedCube = () => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});
export const isSolved = (c) =>
  c.cp.every((v, i) => v === i) && c.co.every((v) => v === 0) &&
  c.ep.every((v, i) => v === i) && c.eo.every((v) => v === 0);

// ------------------------------------------------------------- move tables
// A clockwise quarter turn of face f rotates the layer dot(pos, NORMAL[f])=1
// by -90 degrees about NORMAL[f]: v -> u(u.v) - u x v. Applying that to the
// solved cube gives the move in multiply form: after the move, slot `to`
// holds the cubie previously in slot cp[to], twisted by co[to] more.
function quarterTurn(face) {
  const u = NORMAL[face];
  const rot = (v) => { const c = cross(u, v), d = dot(u, v); return [u[0] * d - c[0], u[1] * d - c[1], u[2] * d - c[2]]; };
  const m = solvedCube();
  const cornerAt = new Map(CORNER_POS.map((p, i) => [p.join(','), i]));
  const edgeAt = new Map(EDGE_POS.map((p, i) => [p.join(','), i]));
  const faceOfNormal = (n) => NORMAL.findIndex((x) => x[0] === n[0] && x[1] === n[1] && x[2] === n[2]);
  for (let i = 0; i < 8; i++) {
    if (dot(CORNER_POS[i], u) !== 1) continue;
    const j = cornerAt.get(rot(CORNER_POS[i]).join(','));
    m.cp[j] = i;
    m.co[j] = CORNER_FACES[j].indexOf(faceOfNormal(rot(NORMAL[CORNER_FACES[i][0]])));
  }
  for (let i = 0; i < 12; i++) {
    if (dot(EDGE_POS[i], u) !== 1) continue;
    const j = edgeAt.get(rot(EDGE_POS[i]).join(','));
    m.ep[j] = i;
    m.eo[j] = EDGE_FACES[j][0] === faceOfNormal(rot(NORMAL[EDGE_FACES[i][0]])) ? 0 : 1;
  }
  return m;
}

/** state = state * move (move in the multiply form above), in place. */
function multiply(c, m) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + m.eo[to]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}

// Move number = face * 3 + power (0 quarter, 1 half, 2 counter-quarter).
const MOVE = [];
for (let f = 0; f < 6; f++) {
  const q = quarterTurn(f);
  const half = multiply(solvedCube(), q); multiply(half, q);
  const counter = multiply(solvedCube(), half); multiply(counter, q);
  MOVE.push(q, half, counter);
}
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export function applyMoves(cube, moves) {
  const c = { cp: cube.cp.slice(), co: cube.co.slice(), ep: cube.ep.slice(), eo: cube.eo.slice() };
  for (const m of moves) multiply(c, MOVE[m]);
  return c;
}

// -------------------------------------------------------------- coordinates
const Cnk = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return s;
};
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POP = new Uint8Array(256);
for (let i = 1; i < 256; i++) POP[i] = POP[i >> 1] + (i & 1);

/** Lehmer rank of a permutation of 0..n-1 (n <= 8). */
function permRank(p, n) {
  let rank = 0, used = 0;
  for (let i = 0; i < n; i++) {
    const v = p[i];
    rank += POP[((1 << v) - 1) & ~used] * FACT[n - 1 - i];
    used |= 1 << v;
  }
  return rank;
}
function permUnrank(rank, n, out) {
  let used = 0;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let k = (rank / f) | 0;
    rank -= k * f;
    let v = -1;
    while (k >= 0) { v++; if (!(used & (1 << v))) k--; }
    out[i] = v;
    used |= 1 << v;
  }
  return out;
}

// Phase-1 coordinates: twist (corner orientation, 3^7), flip (edge
// orientation, 2^11), slice (which 4 of the 12 edge slots hold slice edges,
// C(12,4) = 495, colex rank; the solved slice ranks 494).
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, SLICE_SOLVED = 494;
const twistGet = (co) => { let v = 0; for (let i = 0; i < 7; i++) v = v * 3 + co[i]; return v; };
function twistSet(co, v) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = v % 3; sum += co[i]; v = (v / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
const flipGet = (eo) => { let v = 0; for (let i = 0; i < 11; i++) v = v * 2 + eo[i]; return v; };
function flipSet(eo, v) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = v & 1; sum += eo[i]; v >>= 1; }
  eo[11] = sum & 1;
}
function sliceGet(ep) {
  let rank = 0, k = 0;
  for (let p = 0; p < 12; p++) if (ep[p] >= 8) rank += Cnk(p, ++k);
  return rank;
}
function sliceSet(ep, rank) {
  const pos = [];
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (Cnk(p + 1, k) <= rank) p++;
    pos.unshift(p);
    rank -= Cnk(p, k);
  }
  let ud = 0, sl = 8;
  for (let p = 0; p < 12; p++) ep[p] = pos.includes(p) ? sl++ : ud++;
}

// Phase-2 coordinates (valid inside the subgroup): corner permutation (8!),
// UD-edge permutation (8!), slice-edge permutation (4!).
const N_PERM8 = 40320, N_PERM4 = 24;

// Phase 2's moves: U U2 U' D D2 D' R2 F2 L2 B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face `last` (index last+1; 0 = start): never
// the same face twice, and of two opposite faces only in the order
// U-before-D, R-before-L, F-before-B (they commute, so one order suffices).
function nextMoves(allowed) {
  const out = [];
  for (let last = -1; last < 6; last++) {
    out.push(allowed.filter((m) => {
      const f = (m / 3) | 0;
      return last < 0 || (f !== last && f !== last - 3);
    }));
  }
  return out;
}
const NEXT1 = nextMoves(Array.from({ length: 18 }, (_, m) => m));
const NEXT2 = nextMoves(MOVES2).map((list) => list.map((m) => MOVES2.indexOf(m))); // as MOVES2 slots
// NEXT1 flattened for the phase-1 inner loop, plus a move bitmask per
// last-face slot for intersecting with the zeroing/near-zeroing lists below.
const NEXT1_FLAT = new Int8Array(7 * 18);
const NEXT1_LEN = new Int8Array(7);
const NEXT1_MASK = new Int32Array(7);
NEXT1.forEach((list, i) => {
  NEXT1_LEN[i] = list.length;
  list.forEach((m, k) => { NEXT1_FLAT[i * 18 + k] = m; NEXT1_MASK[i] |= 1 << m; });
});

// ------------------------------------------------------------------- tables
const T = { ready: false };

function coordMoveTable(size, set, get, cornerSide, moves) {
  const table = new Uint16Array(size * moves.length);
  const c = solvedCube();
  const bufCp = new Array(8), bufCo = new Array(8), bufEp = new Array(12), bufEo = new Array(12);
  const view = { cp: bufCp, co: bufCo, ep: bufEp, eo: bufEo };
  for (let i = 0; i < size; i++) {
    set(c, i);
    for (let s = 0; s < moves.length; s++) {
      const m = MOVE[moves[s]];
      if (cornerSide) {
        for (let to = 0; to < 8; to++) { const from = m.cp[to]; bufCp[to] = c.cp[from]; bufCo[to] = (c.co[from] + m.co[to]) % 3; }
        view.ep = c.ep; view.eo = c.eo;
      } else {
        for (let to = 0; to < 12; to++) { const from = m.ep[to]; bufEp[to] = c.ep[from]; bufEo[to] = (c.eo[from] + m.eo[to]) % 2; }
        view.cp = c.cp; view.co = c.co;
      }
      table[i * moves.length + s] = get(view);
    }
  }
  return table;
}

/** Breadth-first exact distances for a pair of coordinates (a, b) with
 *  move tables ta, tb, starting from (startA, startB). */
function pairPruning(na, nb, ta, tb, nMoves, startA, startB) {
  const size = na * nb;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  const start = startA * nb + startB;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i] + 1;
    const a = (i / nb) | 0;
    const b = i - a * nb;
    const ao = a * nMoves, bo = b * nMoves;
    for (let s = 0; s < nMoves; s++) {
      const j = ta[ao + s] * nb + tb[bo + s];
      if (dist[j] === 255) { dist[j] = d; queue[tail++] = j; }
    }
  }
  return dist;
}

export function initTables() {
  if (T.ready) return T.genMs;
  const t0 = Date.now();
  const ALL = Array.from({ length: 18 }, (_, m) => m);
  T.twistMove = coordMoveTable(N_TWIST, (c, v) => twistSet(c.co, v), (c) => twistGet(c.co), true, ALL);
  T.flipMove = coordMoveTable(N_FLIP, (c, v) => flipSet(c.eo, v), (c) => flipGet(c.eo), false, ALL);
  T.sliceMove = coordMoveTable(N_SLICE, (c, v) => sliceSet(c.ep, v), (c) => sliceGet(c.ep), false, ALL);
  const tmp8 = new Array(8), tmp4 = new Array(4);
  T.cornerMove = coordMoveTable(N_PERM8, (c, v) => { c.cp = permUnrank(v, 8, new Array(8)); },
    (c) => permRank(c.cp, 8), true, MOVES2);
  T.udEdgeMove = coordMoveTable(N_PERM8, (c, v) => { permUnrank(v, 8, tmp8); for (let i = 0; i < 8; i++) c.ep[i] = tmp8[i]; for (let i = 8; i < 12; i++) c.ep[i] = i; },
    (c) => permRank(c.ep, 8), false, MOVES2);
  T.slicePermMove = coordMoveTable(N_PERM4, (c, v) => { permUnrank(v, 4, tmp4); for (let i = 0; i < 8; i++) c.ep[i] = i; for (let i = 0; i < 4; i++) c.ep[8 + i] = tmp4[i] + 8; },
    (c) => { for (let i = 0; i < 4; i++) tmp4[i] = c.ep[8 + i] - 8; return permRank(tmp4, 4); }, false, MOVES2);

  // Phase-1 pruning: exact distances of (twist, slice), (flip, slice) and
  // (twist, flip) projections; the max is an admissible phase-1 bound.
  T.pSliceTwist = pairPruning(N_TWIST, N_SLICE, T.twistMove, T.sliceMove, 18, 0, SLICE_SOLVED);
  T.pSliceFlip = pairPruning(N_FLIP, N_SLICE, T.flipMove, T.sliceMove, 18, 0, SLICE_SOLVED);
  T.pTwistFlip = pairPruning(N_TWIST, N_FLIP, T.twistMove, T.flipMove, 18, 0, 0);
  // Phase-2 pruning: exact distances of (corner perm, slice perm) and
  // (UD-edge perm, slice perm) inside the subgroup.
  T.pCornerSlice = pairPruning(N_PERM8, N_PERM4, T.cornerMove, T.slicePermMove, 10, 0, 0);
  T.pUdSlice = pairPruning(N_PERM8, N_PERM4, T.udEdgeMove, T.slicePermMove, 10, 0, 0);
  // Scaled move tables: child coordinate pre-multiplied by the pruning
  // table's row stride, so the inner loops add instead of multiply.
  const scaled = (table, stride) => {
    const out = new Int32Array(table.length);
    for (let i = 0; i < table.length; i++) out[i] = table[i] * stride;
    return out;
  };
  T.twistMoveS = scaled(T.twistMove, N_SLICE);   // index into pSliceTwist rows
  T.flipMoveS = scaled(T.flipMove, N_SLICE);     // index into pSliceFlip rows
  T.twistMoveF = scaled(T.twistMove, N_FLIP);    // index into pTwistFlip rows
  T.cornerMoveS = scaled(T.cornerMove, N_PERM4); // index into pCornerSlice rows
  T.udEdgeMoveS = scaled(T.udEdgeMove, N_PERM4); // index into pUdSlice rows
  // Zeroing / near-zeroing move masks per phase-1 coordinate: moves taking
  // the coordinate to its solved value in one move (zeroing), or to a value
  // that itself zeroes in one more (near-zeroing, solved included). At
  // phase-1 togo 1 (resp. 2) only moves in the intersection of the three
  // coordinates' zeroing (resp. near-zeroing) masks can pass the pruning
  // test, so the last two levels iterate that intersection instead of all
  // moves; traversal order and node counts are unchanged.
  const zeroMasks = (table, size, solved) => {
    const zero = new Int32Array(size), near = new Int32Array(size);
    const canZero = new Uint8Array(size);
    for (let v = 0; v < size; v++) {
      let mask = 0;
      for (let m = 0; m < 18; m++) if (table[v * 18 + m] === solved) mask |= 1 << m;
      zero[v] = mask;
      canZero[v] = mask !== 0 || v === solved ? 1 : 0;
    }
    for (let v = 0; v < size; v++) {
      let mask = 0;
      for (let m = 0; m < 18; m++) if (canZero[table[v * 18 + m]]) mask |= 1 << m;
      near[v] = mask;
    }
    return { zero, near };
  };
  const tz = zeroMasks(T.twistMove, N_TWIST, 0);
  const fz = zeroMasks(T.flipMove, N_FLIP, 0);
  const sz = zeroMasks(T.sliceMove, N_SLICE, SLICE_SOLVED);
  T.twistZero = tz.zero; T.twistNear = tz.near;
  T.flipZero = fz.zero; T.flipNear = fz.near;
  T.sliceZero = sz.zero; T.sliceNear = sz.near;
  T.ready = true;
  T.genMs = Date.now() - t0;
  return T.genMs;
}

const dist1 = (twist, flip, slice) => Math.max(
  T.pSliceTwist[twist * N_SLICE + slice],
  T.pSliceFlip[flip * N_SLICE + slice],
  T.pTwistFlip[twist * N_FLIP + flip]);
const dist2 = (corner, ud, slicePerm) => Math.max(
  T.pCornerSlice[corner * N_PERM4 + slicePerm],
  T.pUdSlice[ud * N_PERM4 + slicePerm]);

// -------------------------------------------------------------------- views
function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}
const invertMoves = (moves) => moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + [2, 1, 0][m % 3]);

// Whole-cube rotations as 3x3 signed permutation matrices (rows).
const ROT_Z = [[0, -1, 0], [1, 0, 0], [0, 0, 1]]; // U/D axis -> R/L axis
const ROT_X = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]; // U/D axis -> F/B axis
const applyMat = (M, v) => M.map((row) => dot(row, v));
const transpose = (M) => M[0].map((_, i) => M.map((row) => row[i]));

function rotateCube(c, M) {
  // Physically rotate every sticker by M, then relabel colours so the centre
  // of each face again names that face. Together that is conjugation by the
  // rotation: the same cube seen with a different axis as U/D.
  const s = toFacelets(c);
  const out = new Array(54);
  for (let f = 0; f < 6; f++) {
    for (let idx = 0; idx < 9; idx++) {
      const row = (idx / 3) | 0, col = idx % 3;
      const pos = [0, 1, 2].map((k) => NORMAL[f][k] + (col - 1) * PIC_RIGHT[f][k] + (1 - row) * PIC_UP[f][k]);
      const rp = applyMat(M, pos);
      const rn = applyMat(M, NORMAL[f]);
      const rf = NORMAL.findIndex((x) => x[0] === rn[0] && x[1] === rn[1] && x[2] === rn[2]);
      out[faceletIndex(rp, rf)] = s[f * 9 + idx];
    }
  }
  const relabel = {};
  for (let f = 0; f < 6; f++) relabel[out[f * 9 + 4]] = FACES[f];
  return parseFacelets(out.map((ch) => relabel[ch]).join(''));
}

/** Map solution faces of a rotated view back: face f -> face with normal M^-1 * NORMAL[f]. */
function unrotateMoves(moves, M) {
  const inv = transpose(M);
  return moves.map((m) => {
    const n = applyMat(inv, NORMAL[(m / 3) | 0]);
    const f = NORMAL.findIndex((x) => x[0] === n[0] && x[1] === n[1] && x[2] === n[2]);
    return f * 3 + (m % 3);
  });
}

const VIEWS = [
  { rot: null, inv: false },
  { rot: null, inv: true },
  { rot: ROT_Z, inv: false },
  { rot: ROT_X, inv: false },
  { rot: ROT_Z, inv: true },
  { rot: ROT_X, inv: true },
];

// All 24 whole-cube rotations (signed permutation matrices, determinant +1),
// ordered so the first entries are the axis-changing ones in VIEWS.
function allRotations() {
  const rots = [];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const permSign = (p) => {
    let inv = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) inv++;
    return inv % 2 ? -1 : 1;
  };
  for (const p of perms) {
    for (let signs = 0; signs < 8; signs++) {
      const sgn = [0, 1, 2].map((i) => (signs & (1 << i) ? -1 : 1));
      if (permSign(p) * sgn[0] * sgn[1] * sgn[2] !== 1) continue;
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < 3; i++) M[i][p[i]] = sgn[i];
      rots.push(M);
    }
  }
  return rots;
}
const ROTATIONS = allRotations();
const isIdentity = (M) => M[0][0] === 1 && M[1][1] === 1 && M[2][2] === 1;
const sameMat = (A, B) => A.flat().join() === B.flat().join();

// ------------------------------------------------------------------- search
/**
 * Solve one cubie state within a fixed node budget shared across views.
 * Returns {moves, nodes, lowerBound, exhausted} — moves is the shortest
 * solution found (verified against the original cube), nodes the search
 * nodes spent. Deterministic: the budget counts nodes, never time.
 */
export function solve(cube, nodeBudget, opts = {}) {
  opts = { nViews: 6, ...opts };
  initTables();
  let best = null;
  let bestLen = 25; // search only for strictly shorter than this
  let spentTotal = 0;
  let lowerBound = 0;
  const viewStats = [];

  let viewList = VIEWS;
  if (opts.nViews) {
    // One rotation per axis: the view's U/D axis points along +y, +x, +z
    // in the original cube, each followed by its inverse — six views.
    // (Rotations that only spin the cube about its U/D axis search an
    // isomorphic tree, and the negative axes duplicate the positive ones
    // with the subgroup flipped, so neither is used; covering all three
    // axes in both directions is what diversifies the search.)
    const axes = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
    const ordered = axes.map((axis) => {
      if (axis[1] === 1) return null;
      return ROTATIONS.find((M) => {
        const a = applyMat(transpose(M), [0, 1, 0]);
        return a[0] === axis[0] && a[1] === axis[1] && a[2] === axis[2];
      });
    });
    viewList = [];
    for (const rot of ordered) {
      viewList.push({ rot, inv: false }, { rot, inv: true });
      if (viewList.length >= opts.nViews) break;
    }
    viewList = viewList.slice(0, opts.nViews);
  }
  const viewCubesAll = viewList.map((v) => {
    let c = v.rot ? rotateCube(cube, v.rot) : cube;
    if (v.inv) c = inverseCube(c);
    return c;
  });
  const viewD1 = viewCubesAll.map((c) => dist1(twistGet(c.co), flipGet(c.eo), sliceGet(c.ep)));
  for (const d of viewD1) lowerBound = Math.max(lowerBound, d);
  // Search the views whose phase 1 starts closest to the subgroup first
  // (stable for ties, so the order stays deterministic).
  const viewIdx = opts.views ??
    viewList.map((_, i) => i).sort((a, b) => viewD1[a] - viewD1[b] || a - b);

  for (let vj = 0; vj < viewIdx.length; vj++) {
    const vi = viewIdx[vj];
    if (bestLen <= 14 || bestLen <= lowerBound) break;
    const remaining = nodeBudget - spentTotal;
    if (remaining <= 0) break;
    const budget = Math.max(1, Math.floor(remaining / (viewIdx.length - vj)));
    const res = solveView(viewCubesAll[vi], budget, bestLen, opts);
    spentTotal += res.nodes;
    viewStats.push({ vi, budget, ...res.stats, bestLenAfter: res.moves ? res.moves.length : null });
    if (res.moves) {
      let moves = res.moves;
      if (viewList[vi].inv) moves = invertMoves(moves);
      if (viewList[vi].rot) moves = unrotateMoves(moves, viewList[vi].rot);
      moves = simplify(moves);
      if (moves.length < bestLen && isSolved(applyMoves(cube, moves))) {
        best = moves;
        bestLen = moves.length;
      }
    }
    if (res.exhausted && best) break; // proven: nothing shorter exists
  }

  if (!best) {
    // Should not happen with a sane budget; keep doubling deterministically
    // until the identity view produces a solution.
    let budget = Math.max(nodeBudget, 100000);
    while (!best) {
      const res = solveView(viewCubesAll[0], budget, 25, opts);
      spentTotal += res.nodes;
      if (res.moves && isSolved(applyMoves(cube, res.moves))) best = simplify(res.moves);
      budget *= 4;
    }
  }
  return { moves: best, nodes: spentTotal, lowerBound, viewStats };
}

/** Merge consecutive turns of one face (defensive; search never emits any). */
function simplify(moves) {
  const out = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (out.length && ((out[out.length - 1] / 3) | 0) === f) {
      const power = ([1, 2, 3][out[out.length - 1] % 3] + [1, 2, 3][m % 3]) % 4;
      out.pop();
      if (power) out.push(f * 3 + [0, 0, 1, 2][power]);
    } else out.push(m);
  }
  return out;
}

/**
 * One view: phase-1 solutions are enumerated at increasing depth d1,
 * collected, deduplicated by their phase-2 state and sorted by the phase-2
 * lower bound; phase 2 is then solved for the best candidates first, each
 * attempt capped so one hard proof cannot eat the budget. A per-level node
 * cap keeps the deepest, widest phase-1 levels from starving the other
 * views. Stops when the node budget is spent. `exhausted` means nothing was
 * truncated and every depth that could beat bestLen was fully enumerated,
 * so no shorter solution exists.
 */
function solveView(cube, budget, bestLen, opts = {}) {
  const attemptCap = opts.attemptCap ?? 30000;
  const collectCap = opts.collectCap ?? 8000;
  const levelCap = opts.levelCap ?? 600000;
  const d1Extra = opts.d1Extra ?? 6;
  const stats = { p1: 0, p2: 0, leaves: 0, attempts: 0, aborts: 0, d1reached: -1 };
  const twist0 = twistGet(cube.co), flip0 = flipGet(cube.eo), slice0 = sliceGet(cube.ep);
  const path = new Int8Array(64);
  let best = null;
  let spent = 0;
  let stop = false;       // global budget spent
  let truncated = false;  // a cap cut the search (not exhaustive)
  let levelStop = false;
  let levelNodes = 0;

  const twistMove = T.twistMove, flipMove = T.flipMove, sliceMove = T.sliceMove;
  const twistMoveS = T.twistMoveS, flipMoveS = T.flipMoveS, twistMoveF = T.twistMoveF;
  const twistZero = T.twistZero, flipZero = T.flipZero, sliceZero = T.sliceZero;
  const twistNear = T.twistNear, flipNear = T.flipNear, sliceNear = T.sliceNear;
  const pST = T.pSliceTwist, pSF = T.pSliceFlip, pTF = T.pTwistFlip;
  const cornerMove = T.cornerMove, udEdgeMove = T.udEdgeMove, slicePermMove = T.slicePermMove;
  const cornerMoveS = T.cornerMoveS, udEdgeMoveS = T.udEdgeMoveS;
  const pCS = T.pCornerSlice, pUS = T.pUdSlice;

  // ---- phase 2: IDA* inside the subgroup, moves ordered by child bound
  let attemptSpent = 0;
  let attemptLimit = attemptCap;
  let attemptAbort = false;
  const p2slot = new Int8Array(64 * 10), p2d = new Int8Array(64 * 10);
  const p2corner = new Int32Array(64 * 10), p2ud = new Int32Array(64 * 10), p2sp = new Int32Array(64 * 10);
  function phase2(depth, togo, corner, ud, slicePerm, lastFace) {
    stats.p2++;
    if (++spent > budget) { stop = true; return false; }
    if (++attemptSpent > attemptLimit) { attemptAbort = true; return false; }
    const d = Math.max(pCS[corner * N_PERM4 + slicePerm], pUS[ud * N_PERM4 + slicePerm]);
    if (d > togo) return false;
    if (togo === 0) return d === 0;
    const next = NEXT2[lastFace + 1];
    const base = depth * 10;
    let n = 0;
    for (let k = 0; k < next.length; k++) {
      const s = next[k];
      const c2 = cornerMove[corner * 10 + s];
      const u2 = udEdgeMove[ud * 10 + s];
      const sp2 = slicePermMove[slicePerm * 10 + s];
      const d2 = Math.max(pCS[cornerMoveS[corner * 10 + s] + sp2], pUS[udEdgeMoveS[ud * 10 + s] + sp2]);
      if (d2 > togo - 1) continue;
      let i = base + n++;
      while (i > base && p2d[i - 1] > d2) {
        p2slot[i] = p2slot[i - 1]; p2d[i] = p2d[i - 1];
        p2corner[i] = p2corner[i - 1]; p2ud[i] = p2ud[i - 1]; p2sp[i] = p2sp[i - 1];
        i--;
      }
      p2slot[i] = s; p2d[i] = d2; p2corner[i] = c2; p2ud[i] = u2; p2sp[i] = sp2;
    }
    for (let k = 0; k < n; k++) {
      const i = base + k;
      const s = p2slot[i];
      path[depth] = MOVES2[s];
      if (phase2(depth + 1, togo - 1, p2corner[i], p2ud[i], p2sp[i], (MOVES2[s] / 3) | 0)) return true;
      if (stop || attemptAbort) return false;
    }
    return false;
  }

  /** Try one candidate at exactly d2 phase-2 moves (breadth attempt). */
  function attemptExact(cand, d1, d2) {
    stats.attempts++;
    for (let i = 0; i < d1; i++) path[i] = cand.p[i];
    attemptLimit = best ? attemptCap : attemptCap * 16;
    attemptSpent = 0;
    attemptAbort = false;
    if (phase2(d1, d2, cand.corner, cand.ud, cand.slicePerm, cand.lastFace)) {
      best = Array.from(path.subarray(0, d1 + d2));
      bestLen = d1 + d2;
    } else if (attemptAbort) { stats.aborts++; truncated = true; }
  }

  // ---- phase 1: enumerate subgroup entries at exact depth, collect them
  let cpBuf = new Int8Array(8), epBuf = new Int8Array(12);
  let cpAlt = new Int8Array(8), epAlt = new Int8Array(12);
  const tmp4 = new Int8Array(4);
  let candidates = [];
  let seenStates = new Set();
  function collectLeaf(d1) {
    stats.leaves++;
    for (let i = 0; i < 8; i++) cpBuf[i] = cube.cp[i];
    for (let i = 0; i < 12; i++) epBuf[i] = cube.ep[i];
    for (let i = 0; i < d1; i++) {
      const m = MOVE[path[i]];
      for (let to = 0; to < 8; to++) cpAlt[to] = cpBuf[m.cp[to]];
      for (let to = 0; to < 12; to++) epAlt[to] = epBuf[m.ep[to]];
      const tc = cpBuf; cpBuf = cpAlt; cpAlt = tc; // ping-pong, no copy back
      const te = epBuf; epBuf = epAlt; epAlt = te;
    }
    const corner = permRank(cpBuf, 8);
    const ud = permRank(epBuf, 8);
    for (let i = 0; i < 4; i++) tmp4[i] = epBuf[8 + i] - 8;
    const slicePerm = permRank(tmp4, 4);
    const d2min = Math.max(pCS[corner * N_PERM4 + slicePerm], pUS[ud * N_PERM4 + slicePerm]);
    if (d1 + d2min >= bestLen) return;
    const key = (corner * N_PERM8 + ud) * N_PERM4 + slicePerm;
    if (seenStates.has(key)) return;
    seenStates.add(key);
    candidates.push({
      p: Array.from(path.subarray(0, d1)), corner, ud, slicePerm, d2min,
      lastFace: d1 === 0 ? -1 : (path[d1 - 1] / 3) | 0,
    });
    if (candidates.length >= collectCap) { levelStop = true; truncated = true; }
  }

  function phase1(depth, togo, twist, flip, slice, lastFace) {
    stats.p1++;
    if (++spent > budget) { stop = true; return; }
    if (++levelNodes > levelCap) { levelStop = true; truncated = true; return; }
    if (togo === 0) {
      if (twist === 0 && flip === 0 && slice === SLICE_SOLVED &&
          (depth === 0 || !IN_MOVES2[path[depth - 1]])) collectLeaf(depth);
      return;
    }
    if (togo === 1 && twist === 0 && flip === 0 && slice === SLICE_SOLVED) return;
    const tw18 = twist * 18, fl18 = flip * 18, sl18 = slice * 18;
    const limit = togo - 1;
    if (togo <= 2) {
      // Last two levels: only moves in the intersection of the three
      // coordinates' zeroing (togo 1) or near-zeroing (togo 2) masks can
      // pass pruning; iterate those, in the same ascending order.
      let mask = NEXT1_MASK[lastFace + 1] & (togo === 1
        ? twistZero[twist] & flipZero[flip] & sliceZero[slice]
        : twistNear[twist] & flipNear[flip] & sliceNear[slice]);
      while (mask) {
        const bit = mask & -mask;
        const m = 31 - Math.clz32(bit);
        mask ^= bit;
        const t2 = twistMove[tw18 + m];
        const f2 = flipMove[fl18 + m];
        const s2 = sliceMove[sl18 + m];
        if (pST[twistMoveS[tw18 + m] + s2] > limit) continue;
        if (pSF[flipMoveS[fl18 + m] + s2] > limit) continue;
        if (pTF[twistMoveF[tw18 + m] + f2] > limit) continue;
        path[depth] = m;
        phase1(depth + 1, limit, t2, f2, s2, (m / 3) | 0);
        if (stop || levelStop) return;
      }
      return;
    }
    const base = (lastFace + 1) * 18, nNext = NEXT1_LEN[lastFace + 1];
    for (let k = 0; k < nNext; k++) {
      const m = NEXT1_FLAT[base + k];
      const t2 = twistMove[tw18 + m];
      const f2 = flipMove[fl18 + m];
      const s2 = sliceMove[sl18 + m];
      if (pST[twistMoveS[tw18 + m] + s2] > limit) continue;
      if (pSF[flipMoveS[fl18 + m] + s2] > limit) continue;
      if (pTF[twistMoveF[tw18 + m] + f2] > limit) continue;
      path[depth] = m;
      phase1(depth + 1, limit, t2, f2, s2, (m / 3) | 0);
      if (stop || levelStop) return;
    }
  }

  const d1min = dist1(twist0, flip0, slice0);
  for (let d1 = d1min; d1 < bestLen && d1 <= d1min + d1Extra && !stop; d1++) {
    stats.d1reached = d1;
    candidates = [];
    seenStates = new Set();
    levelStop = false;
    levelNodes = 0;
    phase1(0, d1, twist0, flip0, slice0, -1);
    candidates.sort((a, b) => a.d2min - b.d2min);
    // Breadth over candidates by target total length: try every candidate
    // that could reach `target` before spending proofs on longer totals
    // for a single candidate.
    for (let target = d1 + (candidates[0]?.d2min ?? 0); target < bestLen && !stop; target++) {
      for (const cand of candidates) {
        if (stop) break;
        if (d1 + cand.d2min > target) break; // sorted: the rest cannot reach it
        attemptExact(cand, d1, target - d1);
        if (bestLen <= target) break;
      }
    }
  }
  if (d1min + d1Extra < bestLen - 1) truncated = true;
  return { moves: best, nodes: Math.min(spent, budget), exhausted: !stop && !truncated, stats };
}
