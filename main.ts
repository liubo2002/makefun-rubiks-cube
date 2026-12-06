import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Faces: U=0, R=1, F=2, D=3, L=4, B=5; Moves: face*3 + power (0=CW, 1=half, 2=CCW)
const MOVE_NAMES: readonly string[] = [
  'U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'",
  'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'",
];

// Corners: URF(0), UFL(1), ULB(2), UBR(3), DFR(4), DLF(5), DBL(6), DRB(7)
const CORNER_FACELETS: readonly (readonly number[])[] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_COLORS: readonly string[] = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

// Edges: UR(0), UF(1), UL(2), UB(3), DR(4), DF(5), DL(6), DB(7), FR(8), FL(9), BL(10), BR(11)
const EDGE_FACELETS: readonly (readonly number[])[] = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_COLORS: readonly string[] = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Six clockwise quarter turns (U, R, F, D, L, B)
const BASIC_CP: readonly (readonly number[])[] = [
  [3, 0, 1, 2, 4, 5, 6, 7], [4, 1, 2, 0, 7, 5, 6, 3], [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4], [0, 2, 6, 3, 4, 1, 5, 7], [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASIC_CO: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0], [2, 0, 0, 1, 1, 0, 0, 2], [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 0, 0, 2, 1, 0], [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP: readonly (readonly number[])[] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASIC_EO: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// All 18 moves expanded to flat cubie tables
const M_CP = new Uint8Array(18 * 8);
const M_CO = new Uint8Array(18 * 8);
const M_EP = new Uint8Array(18 * 12);
const M_EO = new Uint8Array(18 * 12);
const M_EP_SLICE = new Uint8Array(18 * 12);
const M_HAS_EO = new Uint8Array(18);
for (let f = 0; f < 6; f++) {
  const cp = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
  const co = new Uint8Array(8);
  const ep = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const eo = new Uint8Array(12);
  const tcp = new Uint8Array(8), tco = new Uint8Array(8), tep = new Uint8Array(12), teo = new Uint8Array(12);
  for (let p = 0; p < 3; p++) {
    for (let i = 0; i < 8; i++) {
      tcp[i] = cp[BASIC_CP[f][i]];
      tco[i] = (co[BASIC_CP[f][i]] + BASIC_CO[f][i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      tep[i] = ep[BASIC_EP[f][i]];
      teo[i] = eo[BASIC_EP[f][i]] ^ BASIC_EO[f][i];
    }
    cp.set(tcp); co.set(tco); ep.set(tep); eo.set(teo);
    const m = f * 3 + p;
    M_CP.set(cp, m * 8);
    M_CO.set(co, m * 8);
    M_EP.set(ep, m * 12);
    M_EO.set(eo, m * 12);
    let anyEo = 0;
    for (let i = 0; i < 12; i++) {
      M_EP_SLICE[m * 12 + i] = ep[i] >= 8 ? 1 : 0;
      if (eo[i]) anyEo = 1;
    }
    M_HAS_EO[m] = anyEo;
  }
}

// Phase 2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2
const P2_TO_18 = new Uint8Array([0, 1, 2, 4, 7, 9, 10, 11, 13, 16]);
const P2_FACE = new Uint8Array([0, 0, 0, 1, 2, 3, 3, 3, 4, 5]);
// Non-G1 face pairs (R, F, L, B): F' = F2 * F shares identical Phase-1 cosets with F
const PAIR_CW = new Uint8Array([3, 6, 12, 15]);
const PAIR_CCW = new Uint8Array([5, 8, 14, 17]);
const PAIR_HALF = new Uint8Array([4, 7, 13, 16]);
const PAIR_FACE = new Uint8Array([1, 2, 4, 5]);

const CNK: number[][] = Array.from({ length: 13 }, () => new Array<number>(5).fill(0));
for (let n = 0; n <= 12; n++) {
  CNK[n][0] = 1;
  for (let k = 1; k <= 4 && k <= n; k++) CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k];
}
const CNK_FLAT = new Uint16Array(13 * 5);
for (let n = 0; n <= 12; n++) for (let k = 0; k <= 4; k++) CNK_FLAT[n * 5 + k] = CNK[n][k];
const ADD3 = new Uint8Array([0, 1, 2, 1, 2, 0, 2, 0, 1]);

// 120-degree diagonal axis rotation rho: (x, y, z) -> (y, z, x), mapping U->R->F->U and D->L->B->D
const ROT_FACELET = new Uint8Array(54);
const ROT_COLOR: Record<string, string> = { U: 'R', R: 'F', F: 'U', D: 'L', L: 'B', B: 'D' };
const AXIS_FACE_BACK: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5],
  [2, 0, 1, 5, 3, 4],
  [1, 2, 0, 4, 5, 3],
];

(function buildAxisRotation() {
  const coordToIdx = new Map<string, number>();
  const idxToCoord: [number, number, number, number, number, number][] = new Array(54);
  const put = (face: number, r: number, c: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number) => {
    const idx = face * 9 + (r + 1) * 3 + (c + 1);
    coordToIdx.set(`${px},${py},${pz},${nx},${ny},${nz}`, idx);
    idxToCoord[idx] = [px, py, pz, nx, ny, nz];
  };
  for (let r = -1; r <= 1; r++) {
    for (let c = -1; c <= 1; c++) {
      put(0, r, c, c, 1, r, 0, 1, 0);
      put(1, r, c, 1, -r, -c, 1, 0, 0);
      put(2, r, c, c, -r, 1, 0, 0, 1);
      put(3, r, c, c, -1, -r, 0, -1, 0);
      put(4, r, c, -1, -r, c, -1, 0, 0);
      put(5, r, c, -c, -r, -1, 0, 0, -1);
    }
  }
  for (let i = 0; i < 54; i++) {
    const [px, py, pz, nx, ny, nz] = idxToCoord[i];
    const dst = coordToIdx.get(`${py},${pz},${px},${ny},${nz},${nx}`);
    if (dst === undefined) throw new Error('Rotation map error');
    ROT_FACELET[i] = dst;
  }
})();

function rotateFacelets(s: string): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[ROT_FACELET[i]] = ROT_COLOR[s[i]];
  return out.join('');
}

interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

function parseFacelets(s: string): Cubie {
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const cf = CORNER_FACELETS[i];
    let ori = 0;
    while (ori < 3 && s[cf[ori]] !== 'U' && s[cf[ori]] !== 'D') ori++;
    const key = s[cf[ori]] + s[cf[(ori + 1) % 3]] + s[cf[(ori + 2) % 3]];
    cp[i] = CORNER_COLORS.indexOf(key);
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const ef = EDGE_FACELETS[i];
    const a = s[ef[0]], b = s[ef[1]];
    let idx = EDGE_COLORS.indexOf(a + b);
    let o = 0;
    if (idx < 0) {
      idx = EDGE_COLORS.indexOf(b + a);
      o = 1;
    }
    ep[i] = idx;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function invertCubie(c: Cubie): Cubie {
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const j = c.cp[i];
    cp[j] = i;
    co[j] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const j = c.ep[i];
    ep[j] = i;
    eo[j] = c.eo[i];
  }
  return { cp, co, ep, eo };
}

function isSolvedCubie(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Coordinate encoders & decoders
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_SS = 11880;
const N_PERM8 = 40320;
const N_PERM4 = 24;
const N_FS = 64430;
const N_P1_STATES = N_FS * N_TWIST;

function getTwist(co: Uint8Array): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}

function setTwist(t: number, co: Uint8Array): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    const v = t % 3;
    co[i] = v;
    sum += v;
    t = (t / 3) | 0;
  }
  co[7] = (3 - (sum % 3)) % 3;
}

function getFlip(eo: Uint8Array): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = (f << 1) | eo[i];
  return f;
}

function setFlip(f: number, eo: Uint8Array): void {
  let p = 0;
  for (let i = 10; i >= 0; i--) {
    const v = f & 1;
    eo[i] = v;
    p ^= v;
    f >>= 1;
  }
  eo[11] = p;
}

function getSlice(ep: Uint8Array): number {
  let c = 0, k = 0;
  for (let i = 11; i >= 0; i--) {
    if (ep[i] >= 8) {
      k++;
      c += CNK_FLAT[(11 - i) * 5 + k];
    }
  }
  return c;
}

function encodePerm4(a0: number, a1: number, a2: number, a3: number): number {
  let c0 = 0, c1 = 0, c2 = 0;
  if (a1 < a0) c0++;
  if (a2 < a0) c0++;
  if (a3 < a0) c0++;
  if (a2 < a1) c1++;
  if (a3 < a1) c1++;
  if (a3 < a2) c2++;
  return (c0 * 3 + c1) * 2 + c2;
}

function decodePerm4(code: number, out: Uint8Array): void {
  const d2 = code % 2;
  code = (code / 2) | 0;
  const d1 = code % 3;
  const d0 = (code / 3) | 0;
  let mask = 0;
  const ds = [d0, d1, d2, 0];
  for (let i = 0; i < 4; i++) {
    let w = ds[i];
    for (let v = 0; v < 4; v++) {
      if ((mask & (1 << v)) === 0) {
        if (w === 0) {
          out[i] = v;
          mask |= 1 << v;
          break;
        }
        w--;
      }
    }
  }
}

function getSliceSorted(ep: Uint8Array): number {
  let c = 0, k = 0;
  for (let i = 11; i >= 0; i--) {
    if (ep[i] >= 8) {
      k++;
      c += CNK_FLAT[(11 - i) * 5 + k];
    }
  }
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, idx = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) {
      const v = ep[i] - 8;
      if (idx === 0) s0 = v;
      else if (idx === 1) s1 = v;
      else if (idx === 2) s2 = v;
      else s3 = v;
      idx++;
    }
  }
  return c * 24 + encodePerm4(s0, s1, s2, s3);
}

function setSliceSorted(idx: number, ep: Uint8Array): void {
  let c = (idx / 24) | 0;
  const perm = new Uint8Array(4);
  decodePerm4(idx % 24, perm);
  let k = 4, si = 0, oi = 0;
  for (let i = 0; i < 12; i++) {
    const j = 11 - i;
    if (k > 0 && c >= CNK[j][k]) {
      c -= CNK[j][k];
      k--;
      ep[i] = perm[si++] + 8;
    } else {
      ep[i] = oi++;
    }
  }
}

function encodePerm8(arr: Uint8Array): number {
  let code = 0;
  for (let i = 0; i < 7; i++) {
    let c = 0;
    const v = arr[i];
    for (let j = i + 1; j < 8; j++) if (arr[j] < v) c++;
    code = code * (8 - i) + c;
  }
  return code;
}

const DEC8 = new Uint8Array(8);
function decodePerm8(code: number, out: Uint8Array): void {
  let c = code;
  DEC8[7] = 0;
  for (let i = 6; i >= 0; i--) {
    const b = 8 - i;
    DEC8[i] = c % b;
    c = (c / b) | 0;
  }
  let mask = 0;
  for (let i = 0; i < 8; i++) {
    let w = DEC8[i];
    for (let v = 0; v < 8; v++) {
      if ((mask & (1 << v)) === 0) {
        if (w === 0) {
          out[i] = v;
          mask |= 1 << v;
          break;
        }
        w--;
      }
    }
  }
}

// Move and symmetry tables
const twistMove = new Uint16Array(N_TWIST * 18);
const flipMove = new Uint16Array(N_FLIP * 18);
const sliceMove = new Uint16Array(N_SLICE * 18);
const ssMove18 = new Uint16Array(N_SS * 18);
const cpMove18 = new Uint16Array(N_PERM8 * 18);
const cpMoveP2 = new Uint16Array(N_PERM8 * 10);
const epMoveP2 = new Uint16Array(N_PERM8 * 10);
const spMoveP2 = new Uint8Array(N_PERM4 * 10);

// Left-multiplication by R2, F2, L2, B2 on G1 coordinates for 2x {F, F'} suffix pairing
const leftF2Cp = new Uint16Array(4 * N_PERM8);
const leftF2Ep = new Uint16Array(4 * N_PERM8);
const leftF2Sp = new Uint8Array(4 * N_PERM4);

const symMult = new Uint8Array(16 * 16);
const symInv = new Uint8Array(16);
const symMoveT = new Uint8Array(16 * 18);
const twistConj = new Uint16Array(N_TWIST * 16);
const fsClass = new Int32Array(N_SLICE * N_FLIP);
const fsMove = new Int32Array(N_FS * 18);
const fsSelfSym = new Uint16Array(N_FS);

// Phase 1 pruning: exact up to depth 8 (93.75% of states are >= 9), using 2x 17.6MB bitsets + 1MB L2 hash
const p1Le8Bits = new Uint32Array((N_P1_STATES + 31) >>> 5);
const p1Le7Bits = new Uint32Array((N_P1_STATES + 31) >>> 5);
const H6_BITS = 18;
const H6_SIZE = 1 << H6_BITS;
const H6_MASK = H6_SIZE - 1;
const p1Le6Hash = new Uint32Array(H6_SIZE);
let D1_CLS = 0;
let D1_T = 0;

// Phase 2 pruning tables
const pruneCpSp = new Uint8Array(N_PERM8 * N_PERM4);
const pruneEpSp = new Uint8Array(N_PERM8 * N_PERM4);

// Allowed move lists by lastFace (0..5, or 6 = none)
const P1_NEXT: Uint8Array[] = new Array(7);
const P1_LAST: Uint8Array[] = new Array(7);
const P2_NEXT: Uint8Array[] = new Array(7);
const P2_FIRST: Uint8Array[] = new Array(7);
const SUFFIX_PAIRS: Uint8Array[] = new Array(7);

function hashInsertLe6(stateIdx: number, dist: number): void {
  let slot = Math.imul(stateIdx, 2654435761) >>> (32 - H6_BITS);
  const key = (stateIdx << 3) >>> 0;
  while (true) {
    const v = p1Le6Hash[slot];
    if (v === 0) {
      p1Le6Hash[slot] = (key | dist) >>> 0;
      return;
    }
    if ((v & 0xfffffff8) === key) return;
    slot = (slot + 1) & H6_MASK;
  }
}

function lookupLe6(stateIdx: number): number {
  if (stateIdx === 0) return 0;
  let slot = Math.imul(stateIdx, 2654435761) >>> (32 - H6_BITS);
  const key = (stateIdx << 3) >>> 0;
  while (true) {
    const v = p1Le6Hash[slot];
    if (v === 0) return 7;
    if ((v & 0xfffffff8) === key) return v & 7;
    slot = (slot + 1) & H6_MASK;
  }
}

function getP1Full(stateIdx: number): number {
  if (stateIdx === 0) return 0;
  const w = stateIdx >>> 5, bit = 1 << (stateIdx & 31);
  if ((p1Le8Bits[w] & bit) === 0) return 9;
  if ((p1Le7Bits[w] & bit) === 0) return 8;
  return lookupLe6(stateIdx);
}

function initTables(): void {
  const nonG1 = new Set([3, 5, 6, 8, 12, 14, 15, 17]);
  for (let lf = 0; lf <= 6; lf++) {
    const p1n: number[] = [], p1l: number[] = [];
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (lf < 6 && (f === lf || f === lf - 3)) continue;
      p1n.push(m);
      if (nonG1.has(m)) p1l.push(m);
    }
    P1_NEXT[lf] = new Uint8Array(p1n);
    P1_LAST[lf] = new Uint8Array(p1l);

    const spairs: number[] = [];
    for (let pi = 0; pi < 4; pi++) {
      const f = PAIR_FACE[pi];
      if (lf < 6 && (f === lf || f === lf - 3)) continue;
      spairs.push(pi);
    }
    SUFFIX_PAIRS[lf] = new Uint8Array(spairs);

    const p2n: number[] = [], p2f: number[] = [];
    for (let m = 0; m < 10; m++) {
      const f = P2_FACE[m];
      if (lf < 6 && f === lf) continue;
      p2f.push(m);
      if (lf < 6 && f === lf - 3) continue;
      p2n.push(m);
    }
    P2_NEXT[lf] = new Uint8Array(p2n);
    P2_FIRST[lf] = new Uint8Array(p2f);
  }

  // Twist, flip, sliceSorted move tables
  const co = new Uint8Array(8), co2 = new Uint8Array(8);
  for (let t = 0; t < N_TWIST; t++) {
    setTwist(t, co);
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 8; i++) co2[i] = (co[BASIC_CP[f][i]] + BASIC_CO[f][i]) % 3;
      twistMove[t * 18 + f * 3] = getTwist(co2);
    }
  }
  for (let t = 0; t < N_TWIST; t++) {
    for (let f = 0; f < 6; f++) {
      const m0 = f * 3;
      const t1 = twistMove[t * 18 + m0], t2 = twistMove[t1 * 18 + m0], t3 = twistMove[t2 * 18 + m0];
      twistMove[t * 18 + m0 + 1] = t2;
      twistMove[t * 18 + m0 + 2] = t3;
    }
  }

  const eo = new Uint8Array(12), eo2 = new Uint8Array(12);
  for (let fl = 0; fl < N_FLIP; fl++) {
    setFlip(fl, eo);
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 12; i++) eo2[i] = eo[BASIC_EP[f][i]] ^ BASIC_EO[f][i];
      flipMove[fl * 18 + f * 3] = getFlip(eo2);
    }
  }
  for (let fl = 0; fl < N_FLIP; fl++) {
    for (let f = 0; f < 6; f++) {
      const m0 = f * 3;
      const f1 = flipMove[fl * 18 + m0], f2 = flipMove[f1 * 18 + m0], f3 = flipMove[f2 * 18 + m0];
      flipMove[fl * 18 + m0 + 1] = f2;
      flipMove[fl * 18 + m0 + 2] = f3;
    }
  }

  const ep = new Uint8Array(12), ep2 = new Uint8Array(12);
  for (let ss = 0; ss < N_SS; ss++) {
    setSliceSorted(ss, ep);
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 12; i++) ep2[i] = ep[BASIC_EP[f][i]];
      ssMove18[ss * 18 + f * 3] = getSliceSorted(ep2);
    }
  }
  for (let ss = 0; ss < N_SS; ss++) {
    for (let f = 0; f < 6; f++) {
      const m0 = f * 3;
      const s1 = ssMove18[ss * 18 + m0], s2 = ssMove18[s1 * 18 + m0], s3 = ssMove18[s2 * 18 + m0];
      ssMove18[ss * 18 + m0 + 1] = s2;
      ssMove18[ss * 18 + m0 + 2] = s3;
    }
  }
  for (let s = 0; s < N_SLICE; s++) {
    for (let m = 0; m < 18; m++) sliceMove[s * 18 + m] = (ssMove18[(s * 24) * 18 + m] / 24) | 0;
  }
  for (let sp = 0; sp < N_PERM4; sp++) {
    for (let pm = 0; pm < 10; pm++) spMoveP2[sp * 10 + pm] = ssMove18[sp * 18 + P2_TO_18[pm]];
  }

  // Single 40320 pass for cpMove18, epMoveP2 generators, leftF2Cp, and leftF2Ep
  const p2EP: Uint8Array[] = [];
  for (let pm = 0; pm < 10; pm++) p2EP.push(M_EP.subarray(P2_TO_18[pm] * 12, P2_TO_18[pm] * 12 + 8));
  const genP2 = [0, 3, 4, 5, 8, 9];
  const p8 = new Uint8Array(8), p8b = new Uint8Array(8);
  for (let idx = 0; idx < N_PERM8; idx++) {
    decodePerm8(idx, p8);
    const cBase = idx * 18;
    for (let f = 0; f < 6; f++) {
      const bcp = BASIC_CP[f];
      for (let i = 0; i < 8; i++) p8b[i] = p8[bcp[i]];
      cpMove18[cBase + f * 3] = encodePerm8(p8b);
    }
    const eBase = idx * 10;
    for (let gi = 0; gi < 6; gi++) {
      const pm = genP2[gi], pp = p2EP[pm];
      for (let i = 0; i < 8; i++) p8b[i] = p8[pp[i]];
      epMoveP2[eBase + pm] = encodePerm8(p8b);
    }
    for (let pi = 0; pi < 4; pi++) {
      const mHalf = PAIR_HALF[pi];
      const mcp = mHalf * 8;
      for (let i = 0; i < 8; i++) p8b[i] = M_CP[mcp + p8[i]];
      leftF2Cp[pi * N_PERM8 + idx] = encodePerm8(p8b);
      const mep = mHalf * 12;
      for (let i = 0; i < 8; i++) p8b[i] = M_EP[mep + p8[i]];
      leftF2Ep[pi * N_PERM8 + idx] = encodePerm8(p8b);
    }
  }
  for (let idx = 0; idx < N_PERM8; idx++) {
    const base = idx * 18;
    for (let f = 0; f < 6; f++) {
      const m0 = f * 3;
      const c1 = cpMove18[base + m0], c2 = cpMove18[c1 * 18 + m0], c3 = cpMove18[c2 * 18 + m0];
      cpMove18[base + m0 + 1] = c2;
      cpMove18[base + m0 + 2] = c3;
    }
    const p2b = idx * 10;
    for (let pm = 0; pm < 10; pm++) cpMoveP2[p2b + pm] = cpMove18[base + P2_TO_18[pm]];
    const u1 = epMoveP2[p2b + 0], u2 = epMoveP2[u1 * 10 + 0], u3 = epMoveP2[u2 * 10 + 0];
    epMoveP2[p2b + 1] = u2;
    epMoveP2[p2b + 2] = u3;
    const d1 = epMoveP2[p2b + 5], d2 = epMoveP2[d1 * 10 + 5], d3 = epMoveP2[d2 * 10 + 5];
    epMoveP2[p2b + 6] = d2;
    epMoveP2[p2b + 7] = d3;
  }

  const sp4 = new Uint8Array(4), sp4b = new Uint8Array(4);
  for (let sp = 0; sp < N_PERM4; sp++) {
    decodePerm4(sp, sp4);
    for (let pi = 0; pi < 4; pi++) {
      const mep = PAIR_HALF[pi] * 12;
      for (let i = 0; i < 4; i++) sp4b[i] = M_EP[mep + sp4[i] + 8] - 8;
      leftF2Sp[pi * 24 + sp] = encodePerm4(sp4b[0], sp4b[1], sp4b[2], sp4b[3]);
    }
  }

  // D4h symmetry group (16 symmetries preserving the U/D axis)
  const applyMat = (s: number, x: number, y: number, z: number): [number, number, number] => {
    const c = s & 3, u = (s >> 2) & 1, mir = (s >> 3) & 1;
    let nx = x, ny = y, nz = z;
    for (let k = 0; k < c; k++) {
      const tx = nz;
      nz = -nx;
      nx = tx;
    }
    if (u) {
      ny = -ny;
      nz = -nz;
    }
    if (mir) nx = -nx;
    return [nx, ny, nz];
  };
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      const a1 = applyMat(a, ...applyMat(b, 1, 0, 0));
      const a2 = applyMat(a, ...applyMat(b, 0, 1, 0));
      const a3 = applyMat(a, ...applyMat(b, 0, 0, 1));
      for (let k = 0; k < 16; k++) {
        const b1 = applyMat(k, 1, 0, 0), b2 = applyMat(k, 0, 1, 0), b3 = applyMat(k, 0, 0, 1);
        if (a1[0] === b1[0] && a1[1] === b1[1] && a1[2] === b1[2] &&
            a2[0] === b2[0] && a2[1] === b2[1] && a2[2] === b2[2] &&
            a3[0] === b3[0] && a3[1] === b3[1] && a3[2] === b3[2]) {
          symMult[(a << 4) | b] = k;
          if (k === 0) symInv[a] = b;
          break;
        }
      }
    }
  }
  const faceNormal: readonly [number, number, number][] = [
    [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
  ];
  for (let f = 0; f < 6; f++) {
    for (let s = 0; s < 16; s++) {
      const [nx, ny, nz] = applyMat(s, ...faceNormal[f]);
      const nf = faceNormal.findIndex((p) => p[0] === nx && p[1] === ny && p[2] === nz);
      const mir = (s & 8) !== 0;
      for (let p = 0; p < 3; p++) symMoveT[s * 18 + (f * 3 + p)] = nf * 3 + (mir ? 2 - p : p);
    }
  }
  const cornerXYZ: readonly [number, number, number][] = [
    [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
    [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
  ];
  const edgeXYZ: readonly [number, number, number][] = [
    [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
    [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
    [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
  ];
  const cMap: Uint8Array[] = [], eMap: Uint8Array[] = [];
  for (let s = 0; s < 16; s++) {
    const cm = new Uint8Array(8), em = new Uint8Array(12);
    for (let i = 0; i < 8; i++) {
      const [x, y, z] = applyMat(s, ...cornerXYZ[i]);
      cm[i] = cornerXYZ.findIndex((p) => p[0] === x && p[1] === y && p[2] === z);
    }
    for (let i = 0; i < 12; i++) {
      const [x, y, z] = applyMat(s, ...edgeXYZ[i]);
      em[i] = edgeXYZ.findIndex((p) => p[0] === x && p[1] === y && p[2] === z);
    }
    cMap.push(cm);
    eMap.push(em);
  }
  for (let t = 0; t < N_TWIST; t++) {
    setTwist(t, co);
    for (let s = 0; s < 16; s++) {
      const cm = cMap[s], neg = (s & 8) !== 0;
      for (let i = 0; i < 8; i++) co2[cm[i]] = neg ? (3 - co[i]) % 3 : co[i];
      twistConj[(t << 4) | s] = getTwist(co2);
    }
  }
  const sliceConj = new Uint16Array(N_SLICE * 16);
  const sliceFlipMask = new Uint16Array(N_SLICE);
  const occ = new Uint8Array(12), occ2 = new Uint8Array(12);
  for (let sl = 0; sl < N_SLICE; sl++) {
    let c = sl, k = 4, fmask = 0;
    for (let i = 0; i < 12; i++) {
      const j = 11 - i;
      if (k > 0 && c >= CNK[j][k]) {
        c -= CNK[j][k];
        k--;
        occ[i] = 1;
      } else {
        occ[i] = 0;
      }
      if (i < 11 && (i < 8 ? occ[i] === 1 : occ[i] === 0)) fmask |= 1 << (10 - i);
    }
    sliceFlipMask[sl] = fmask;
    for (let s = 0; s < 16; s++) {
      const em = eMap[s];
      for (let i = 0; i < 12; i++) occ2[em[i]] = occ[i];
      let nsl = 0, nk = 0;
      for (let i = 11; i >= 0; i--) {
        if (occ2[i]) {
          nk++;
          nsl += CNK[11 - i][nk];
        }
      }
      sliceConj[(sl << 4) | s] = nsl;
    }
  }
  const flipPerm = new Uint16Array(N_FLIP * 16);
  for (let fl = 0; fl < N_FLIP; fl++) {
    setFlip(fl, eo);
    for (let s = 0; s < 16; s++) {
      const em = eMap[s];
      for (let i = 0; i < 12; i++) eo2[em[i]] = eo[i];
      flipPerm[(fl << 4) | s] = getFlip(eo2);
    }
  }
  fsClass.fill(-1);
  const fsRep = new Int32Array(N_FS);
  let numFS = 0;
  for (let sl = 0; sl < N_SLICE; sl++) {
    const slBase = sl << 4, fmask = sliceFlipMask[sl];
    for (let fl = 0; fl < N_FLIP; fl++) {
      const raw = (sl << 11) | fl;
      if (fsClass[raw] !== -1) continue;
      const cls = numFS++;
      fsRep[cls] = raw;
      let selfMask = 0;
      const fpBase = fl << 4, fxBase = (fl ^ fmask) << 4;
      for (let s = 0; s < 16; s++) {
        const nsl = sliceConj[slBase | s];
        const nfl = (s & 1) ? flipPerm[fxBase | s] : flipPerm[fpBase | s];
        const nraw = (nsl << 11) | nfl;
        if (nraw === raw) selfMask |= 1 << s;
        if (fsClass[nraw] === -1) fsClass[nraw] = (cls << 4) | symInv[s];
      }
      fsSelfSym[cls] = selfMask;
    }
  }
  for (let cls = 0; cls < N_FS; cls++) {
    const raw = fsRep[cls], sl = raw >>> 11, fl = raw & 2047;
    const sBase = sl * 18, fBase = fl * 18, outBase = cls * 18;
    for (let m = 0; m < 18; m++) fsMove[outBase + m] = fsClass[(sliceMove[sBase + m] << 11) | flipMove[fBase + m]];
  }

  // Phase 1 BFS: exact depths 0..6 in p1Le6Hash, depth <= 7 in p1Le7Bits, depth <= 8 in p1Le8Bits
  p1Le7Bits[0] = 1;
  p1Le8Bits[0] = 1;
  let curQ = new Int32Array(1);
  curQ[0] = 0;
  const nextQ = new Int32Array(800_000);
  for (let d = 0; d < 7; d++) {
    const nd = d + 1;
    const storeHash = nd <= 6;
    let nTail = 0;
    const qLen = curQ.length;
    for (let qi = 0; qi < qLen; qi++) {
      const packed = curQ[qi];
      const cls = packed >>> 12, t = packed & 4095;
      const fsBase = cls * 18, tBase = t * 18;
      for (let m = 0; m < 18; m++) {
        const fse = fsMove[fsBase + m];
        const ncls = fse >>> 4, nsym = fse & 15;
        const nt = twistConj[(twistMove[tBase + m] << 4) | nsym];
        const nst = ncls * N_TWIST + nt;
        const w = nst >>> 5, bit = 1 << (nst & 31);
        if ((p1Le7Bits[w] & bit) === 0) {
          p1Le7Bits[w] |= bit;
          p1Le8Bits[w] |= bit;
          if (storeHash) {
            hashInsertLe6(nst, nd);
            if (nd === 1) {
              D1_CLS = ncls;
              D1_T = nt;
            }
          }
          nextQ[nTail++] = (ncls << 12) | nt;
          const smask = fsSelfSym[ncls];
          if (smask !== 1) {
            const ntBase = nt << 4;
            for (let ss = 1; ss < 16; ss++) {
              if (smask & (1 << ss)) {
                const snt = twistConj[ntBase | ss];
                const snst = ncls * N_TWIST + snt;
                const sw = snst >>> 5, sbit = 1 << (snst & 31);
                if ((p1Le7Bits[sw] & sbit) === 0) {
                  p1Le7Bits[sw] |= sbit;
                  p1Le8Bits[sw] |= sbit;
                  if (storeHash) hashInsertLe6(snst, nd);
                  nextQ[nTail++] = (ncls << 12) | snt;
                }
              }
            }
          }
        }
      }
    }
    curQ = nextQ.slice(0, nTail);
  }
  // Depth 7 -> Depth 8: mark p1Le8Bits only
  const qLen = curQ.length;
  for (let qi = 0; qi < qLen; qi++) {
    const packed = curQ[qi];
    const cls = packed >>> 12, t = packed & 4095;
    const fsBase = cls * 18, tBase = t * 18;
    for (let m = 0; m < 18; m++) {
      const fse = fsMove[fsBase + m];
      const ncls = fse >>> 4, nsym = fse & 15;
      const nt = twistConj[(twistMove[tBase + m] << 4) | nsym];
      const nst = ncls * N_TWIST + nt;
      const w = nst >>> 5, bit = 1 << (nst & 31);
      if ((p1Le8Bits[w] & bit) === 0) {
        p1Le8Bits[w] |= bit;
        const smask = fsSelfSym[ncls];
        if (smask !== 1) {
          const ntBase = nt << 4;
          for (let ss = 1; ss < 16; ss++) {
            if (smask & (1 << ss)) {
              const snst = ncls * N_TWIST + twistConj[ntBase | ss];
              p1Le8Bits[snst >>> 5] |= 1 << (snst & 31);
            }
          }
        }
      }
    }
  }

  // Phase 2 pruning tables (packed (perm << 5) | sp queue)
  const q2 = new Int32Array(N_PERM8 * N_PERM4);
  pruneCpSp.fill(255);
  pruneCpSp[0] = 0;
  let h = 0, tl = 0;
  q2[tl++] = 0;
  while (h < tl) {
    const pk = q2[h++];
    const c = pk >>> 5, sp = pk & 31;
    const nd = pruneCpSp[c * 24 + sp] + 1;
    const cb = c * 10, sb = sp * 10;
    for (let pm = 0; pm < 10; pm++) {
      const nc = cpMoveP2[cb + pm], nsp = spMoveP2[sb + pm];
      const nst = nc * 24 + nsp;
      if (pruneCpSp[nst] === 255) {
        pruneCpSp[nst] = nd;
        q2[tl++] = (nc << 5) | nsp;
      }
    }
  }
  pruneEpSp.fill(255);
  pruneEpSp[0] = 0;
  h = 0;
  tl = 0;
  q2[tl++] = 0;
  while (h < tl) {
    const pk = q2[h++];
    const e = pk >>> 5, sp = pk & 31;
    const nd = pruneEpSp[e * 24 + sp] + 1;
    const eb = e * 10, sb = sp * 10;
    for (let pm = 0; pm < 10; pm++) {
      const ne = epMoveP2[eb + pm], nsp = spMoveP2[sb + pm];
      const nst = ne * 24 + nsp;
      if (pruneEpSp[nst] === 255) {
        pruneEpSp[nst] = nd;
        q2[tl++] = (ne << 5) | nsp;
      }
    }
  }
}

function simplifyMoves(moves: number[]): number[] {
  const out = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const fi = (out[i] / 3) | 0;
      const opp = fi < 3 ? fi + 3 : fi - 3;
      for (let j = i + 1; j < out.length; j++) {
        const fj = (out[j] / 3) | 0;
        if (fj === fi) {
          const p = ((out[i] % 3) + 1 + (out[j] % 3) + 1) % 4;
          out.splice(j, 1);
          if (p === 0) out.splice(i, 1);
          else out[i] = fi * 3 + (p - 1);
          changed = true;
          break;
        }
        if (fj !== opp) break;
      }
      if (changed) break;
    }
  }
  return out;
}

// Deterministic per-cube work budget (child/lookup count across all phases, axes, suffixes)
const TARGET_EARLY_STOP = 14;
const WORK_BUDGET = 22_000_000;

// Reusable search buffers
const p1Moves = new Uint8Array(32);
const p2Moves = new Uint8Array(32);
const cpStack = new Uint16Array(32);
const ssStack = new Uint16Array(32);
const epTmpA = new Uint8Array(12);
const epTmpB = new Uint8Array(12);
const leafCubie: Cubie = {
  cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12),
};
const tmpCubies: Cubie[] = Array.from({ length: 8 }, () => ({
  cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12),
}));

let totalWork = 0;
let sliceLimit = 0;
let bestMoves: number[] = [];
let bestLen = 999;
let stopEarly = false;
let curAxis = 0;
let curInv = false;
let curD1 = 0;
let curSuffix: number[] = [];
let curPairIdx = -1;
let curEp = new Uint8Array(12);
let validPly = 0;
let p2FoundLen = -1;
let maxP2Cap = 12;

function mapMovesBack(raw: number[], axis: number, inv: boolean): number[] {
  const fMap = AXIS_FACE_BACK[axis];
  const len = raw.length;
  const out = new Array<number>(len);
  if (inv) {
    for (let i = 0; i < len; i++) {
      const m = raw[len - 1 - i];
      out[i] = fMap[(m / 3) | 0] * 3 + (2 - (m % 3));
    }
  } else {
    for (let i = 0; i < len; i++) {
      const m = raw[i];
      out[i] = fMap[(m / 3) | 0] * 3 + (m % 3);
    }
  }
  return simplifyMoves(out);
}

function recordSol(d1: number, d2: number, firstSuffixOverride: number): void {
  const tLen = curSuffix.length;
  const raw = new Array<number>(d1 + d2 + tLen);
  for (let i = 0; i < d1; i++) raw[i] = p1Moves[i];
  for (let i = 0; i < d2; i++) raw[d1 + i] = P2_TO_18[p2Moves[i]];
  if (tLen > 0) {
    raw[d1 + d2] = firstSuffixOverride;
    for (let i = 1; i < tLen; i++) raw[d1 + d2 + i] = curSuffix[i];
  }
  const sol = mapMovesBack(raw, curAxis, curInv);
  if (sol.length < bestLen) {
    bestLen = sol.length;
    bestMoves = sol;
    if (bestLen <= TARGET_EARLY_STOP) stopEarly = true;
  }
}

function searchP2(cp: number, udep: number, sp: number, rem: number, ply: number, lastFace: number): boolean {
  if (totalWork >= sliceLimit) return false;
  const moves = ply === 0 ? P2_FIRST[lastFace] : P2_NEXT[lastFace];
  const nMoves = moves.length;
  totalWork += nMoves;
  const cb = cp * 10, eb = udep * 10, sb = sp * 10, nr = rem - 1;
  for (let i = 0; i < nMoves; i++) {
    const pm = moves[i];
    const ncp = cpMoveP2[cb + pm];
    const nsp = spMoveP2[sb + pm];
    if (pruneCpSp[ncp * 24 + nsp] > nr) continue;
    const nep = epMoveP2[eb + pm];
    if (pruneEpSp[nep * 24 + nsp] > nr) continue;
    p2Moves[ply] = pm;
    if (nr === 0) {
      p2FoundLen = ply + 1;
      return true;
    }
    if (searchP2(ncp, nep, nsp, nr, ply + 1, P2_FACE[pm])) return true;
    if (totalWork >= sliceLimit) return false;
  }
  return false;
}

function evalLeaf(): void {
  totalWork += 2;
  const d1 = curD1;
  const tLen = curSuffix.length;
  let maxP2 = bestLen - 1 - d1 - tLen;
  if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
  if (maxP2 < 0) return;

  while (validPly < d1) {
    const mv = p1Moves[validPly];
    cpStack[validPly + 1] = cpMove18[cpStack[validPly] * 18 + mv];
    ssStack[validPly + 1] = ssMove18[ssStack[validPly] * 18 + mv];
    validPly++;
  }
  const cp = cpStack[d1];
  const sp = ssStack[d1];
  const hc1 = pruneCpSp[cp * 24 + sp];

  let cp2 = 0, sp2 = 0, hc2 = 99;
  const pi = curPairIdx;
  if (pi >= 0) {
    cp2 = leftF2Cp[pi * N_PERM8 + cp];
    sp2 = leftF2Sp[pi * 24 + sp];
    hc2 = pruneCpSp[cp2 * 24 + sp2];
  }
  if (hc1 > maxP2 && hc2 > maxP2) return;

  let src = curEp, dst = epTmpA, alt = epTmpB;
  for (let k = 0; k < d1; k++) {
    const mb = p1Moves[k] * 12;
    for (let i = 0; i < 12; i++) dst[i] = src[M_EP[mb + i]];
    src = dst;
    dst = alt;
    alt = src;
  }
  const udep = encodePerm8(src);
  const lastP1Face = d1 > 0 ? ((p1Moves[d1 - 1] / 3) | 0) : 6;

  if (hc1 <= maxP2) {
    const he1 = pruneEpSp[udep * 24 + sp];
    const h2 = hc1 > he1 ? hc1 : he1;
    if (h2 <= maxP2) {
      if (h2 === 0) {
        recordSol(d1, 0, pi >= 0 ? PAIR_CW[pi] : 0);
      } else {
        for (let d2 = h2; d2 <= maxP2; d2++) {
          p2FoundLen = -1;
          if (searchP2(cp, udep, sp, d2, 0, lastP1Face)) {
            recordSol(d1, p2FoundLen, pi >= 0 ? PAIR_CW[pi] : 0);
            break;
          }
          if (totalWork >= sliceLimit || stopEarly) return;
        }
      }
      if (stopEarly) return;
      maxP2 = bestLen - 1 - d1 - tLen;
      if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
    }
  }

  if (pi >= 0 && hc2 <= maxP2 && totalWork < sliceLimit) {
    const udep2 = leftF2Ep[pi * N_PERM8 + udep];
    const he2 = pruneEpSp[udep2 * 24 + sp2];
    const h2 = hc2 > he2 ? hc2 : he2;
    if (h2 <= maxP2) {
      if (h2 === 0) {
        recordSol(d1, 0, PAIR_CCW[pi]);
      } else {
        for (let d2 = h2; d2 <= maxP2; d2++) {
          p2FoundLen = -1;
          if (searchP2(cp2, udep2, sp2, d2, 0, lastP1Face)) {
            recordSol(d1, p2FoundLen, PAIR_CCW[pi]);
            break;
          }
          if (totalWork >= sliceLimit || stopEarly) return;
        }
      }
    }
  }
}

function searchP1Sym(cls: number, tSym: number, sym: number, rem: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  if (rem === 0) {
    evalLeaf();
    return;
  }
  const moves = rem === 1 ? P1_LAST[lastFace] : P1_NEXT[lastFace];
  const nMoves = moves.length;
  totalWork += nMoves;
  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const symBase = sym * 18;
  const nextRem = rem - 1;

  if (nextRem === 0) {
    for (let i = 0; i < nMoves; i++) {
      const m = moves[i];
      const mc = symMoveT[symBase + m];
      const fse = fsMove[fsBase + mc];
      if ((fse >>> 4) !== 0) continue;
      if (twistConj[(twistMove[tBase + mc] << 4) | (fse & 15)] !== 0) continue;
      p1Moves[ply] = m;
      if (validPly > ply) validPly = ply;
      evalLeaf();
      if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
    }
    return;
  }

  if (nextRem === 1) {
    for (let i = 0; i < nMoves; i++) {
      const m = moves[i];
      const mc = symMoveT[symBase + m];
      const fse = fsMove[fsBase + mc];
      if ((fse >>> 4) !== D1_CLS) continue;
      const sStep = fse & 15;
      if (twistConj[(twistMove[tBase + mc] << 4) | sStep] !== D1_T) continue;
      p1Moves[ply] = m;
      if (validPly > ply) validPly = ply;
      searchP1Sym(D1_CLS, D1_T, symMult[(sStep << 4) | sym], 1, ply + 1, (m / 3) | 0);
      if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
    }
    return;
  }

  if (nextRem === 8) {
    for (let i = 0; i < nMoves; i++) {
      const m = moves[i];
      const mc = symMoveT[symBase + m];
      const fse = fsMove[fsBase + mc];
      const ncls = fse >>> 4;
      const sStep = fse & 15;
      const nt = twistConj[(twistMove[tBase + mc] << 4) | sStep];
      const idx = ncls * N_TWIST + nt;
      if ((p1Le8Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
      p1Moves[ply] = m;
      if (validPly > ply) validPly = ply;
      searchP1Sym(ncls, nt, symMult[(sStep << 4) | sym], 8, ply + 1, (m / 3) | 0);
      if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
    }
    return;
  }

  if (nextRem === 7) {
    for (let i = 0; i < nMoves; i++) {
      const m = moves[i];
      const mc = symMoveT[symBase + m];
      const fse = fsMove[fsBase + mc];
      const ncls = fse >>> 4;
      const sStep = fse & 15;
      const nt = twistConj[(twistMove[tBase + mc] << 4) | sStep];
      const idx = ncls * N_TWIST + nt;
      if ((p1Le7Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
      p1Moves[ply] = m;
      if (validPly > ply) validPly = ply;
      searchP1Sym(ncls, nt, symMult[(sStep << 4) | sym], 7, ply + 1, (m / 3) | 0);
      if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
    }
    return;
  }

  if (nextRem <= 6) {
    for (let i = 0; i < nMoves; i++) {
      const m = moves[i];
      const mc = symMoveT[symBase + m];
      const fse = fsMove[fsBase + mc];
      const ncls = fse >>> 4;
      const sStep = fse & 15;
      const nt = twistConj[(twistMove[tBase + mc] << 4) | sStep];
      const idx = ncls * N_TWIST + nt;
      if (lookupLe6(idx) > nextRem) continue;
      p1Moves[ply] = m;
      if (validPly > ply) validPly = ply;
      searchP1Sym(ncls, nt, symMult[(sStep << 4) | sym], nextRem, ply + 1, (m / 3) | 0);
      if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
    }
    return;
  }

  for (let i = 0; i < nMoves; i++) {
    const m = moves[i];
    const mc = symMoveT[symBase + m];
    const fse = fsMove[fsBase + mc];
    const ncls = fse >>> 4;
    const sStep = fse & 15;
    const nt = twistConj[(twistMove[tBase + mc] << 4) | sStep];
    p1Moves[ply] = m;
    if (validPly > ply) validPly = ply;
    searchP1Sym(ncls, nt, symMult[(sStep << 4) | sym], nextRem, ply + 1, (m / 3) | 0);
    if (totalWork >= sliceLimit || stopEarly || curD1 + curSuffix.length >= bestLen) return;
  }
}

function leftMulMove(m: number, c: Cubie, out: Cubie): void {
  const cpb = m * 8, epb = m * 12;
  const ccp = c.cp, cco = c.co, cep = c.ep, ceo = c.eo;
  const ocp = out.cp, oco = out.co, oep = out.ep, oeo = out.eo;
  for (let i = 0; i < 8; i++) {
    const v = ccp[i];
    ocp[i] = M_CP[cpb + v];
    oco[i] = ADD3[M_CO[cpb + v] * 3 + cco[i]];
  }
  for (let i = 0; i < 12; i++) {
    const v = cep[i];
    oep[i] = M_EP[epb + v];
    oeo[i] = M_EO[epb + v] ^ ceo[i];
  }
}

function dfsSuffixPaired(baseC: Cubie, depth: number, targetT: number, minD1: number, maxD1: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
  if (depth === targetT - 1) {
    const pairs = SUFFIX_PAIRS[lastFace];
    const nPairs = pairs.length;
    totalWork += nPairs * 6;
    const bcp = baseC.cp, bco = baseC.co, bep = baseC.ep, beo = baseC.eo;
    const parentFlip = getFlip(beo);
    let hiCap = maxD1;
    const lim = bestLen - 1 - targetT;
    if (lim < hiCap) hiCap = lim;
    if (hiCap < minD1) return;

    for (let i = 0; i < nPairs; i++) {
      const pi = pairs[i];
      const m = PAIR_CW[pi];
      const cpb = m * 8, epb = m * 12;
      let sl = 0, k = 0;
      for (let j = 11; j >= 0; j--) {
        if (M_EP_SLICE[epb + bep[j]]) {
          k++;
          sl += CNK_FLAT[(11 - j) * 5 + k];
        }
      }
      let fl = parentFlip;
      if (M_HAS_EO[m]) {
        fl = 0;
        for (let j = 0; j < 11; j++) fl = (fl << 1) | (M_EO[epb + bep[j]] ^ beo[j]);
      }
      let tw = 0;
      for (let j = 0; j < 7; j++) tw = tw * 3 + ADD3[M_CO[cpb + bcp[j]] * 3 + bco[j]];

      const fse = fsClass[(sl << 11) | fl];
      const cls = fse >>> 4;
      const sym = fse & 15;
      const tSym = twistConj[(tw << 4) | sym];
      const idx = cls * N_TWIST + tSym;

      let h: number;
      if (hiCap <= 6) {
        h = lookupLe6(idx);
        if (h > hiCap) continue;
      } else if (hiCap === 7) {
        if ((p1Le7Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
        h = minD1 === 7 ? 7 : lookupLe6(idx);
        if (h > hiCap) continue;
      } else if (hiCap === 8) {
        if ((p1Le8Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
        h = minD1 === 8 ? 8 : ((p1Le7Bits[idx >>> 5] & (1 << (idx & 31))) === 0 ? 8 : lookupLe6(idx));
        if (h > hiCap) continue;
      } else {
        h = getP1Full(idx);
        if (h > hiCap) continue;
      }

      leftMulMove(m, baseC, leafCubie);
      curPairIdx = pi;
      cpStack[0] = encodePerm8(leafCubie.cp);
      ssStack[0] = getSliceSorted(leafCubie.ep);
      curEp = leafCubie.ep;
      const lo = h > minD1 ? h : minD1;
      for (let d1 = lo; d1 <= hiCap; d1++) {
        if (totalWork >= sliceLimit || stopEarly || d1 + targetT >= bestLen) return;
        curD1 = d1;
        validPly = 0;
        searchP1Sym(cls, tSym, sym, d1, 0, 6);
        const newLim = bestLen - 1 - targetT;
        if (newLim < hiCap) hiCap = newLim;
      }
      if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
    }
    return;
  }

  const moves = P1_NEXT[lastFace];
  const nextC = tmpCubies[depth];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    leftMulMove(m, baseC, nextC);
    curSuffix[targetT - 1 - depth] = m;
    dfsSuffixPaired(nextC, depth + 1, targetT, minD1, maxD1, (m / 3) | 0);
    if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
  }
}

interface SearchTask {
  t: number;
  minD1: number;
  maxD1: number;
  p2Cap: number;
}

const STAGE2_TASKS: readonly SearchTask[] = [
  { t: 0, minD1: 0, maxD1: 10, p2Cap: 12 },
  { t: 1, minD1: 1, maxD1: 9,  p2Cap: 12 },
  { t: 2, minD1: 2, maxD1: 8,  p2Cap: 11 },
  { t: 3, minD1: 3, maxD1: 8,  p2Cap: 10 },
  { t: 2, minD1: 9, maxD1: 9,  p2Cap: 10 },
  { t: 1, minD1: 10, maxD1: 10, p2Cap: 10 },
  { t: 0, minD1: 11, maxD1: 11, p2Cap: 10 },
  { t: 4, minD1: 4, maxD1: 8,  p2Cap: 10 },
  { t: 3, minD1: 9, maxD1: 9,  p2Cap: 10 },
  { t: 2, minD1: 10, maxD1: 10, p2Cap: 10 },
  { t: 1, minD1: 11, maxD1: 11, p2Cap: 10 },
  { t: 0, minD1: 12, maxD1: 12, p2Cap: 10 },
  { t: 5, minD1: 5, maxD1: 7,  p2Cap: 10 },
];

const STAGE3_TASKS: readonly SearchTask[] = [
  { t: 5, minD1: 8, maxD1: 8,  p2Cap: 10 },
  { t: 4, minD1: 9, maxD1: 9,  p2Cap: 10 },
  { t: 3, minD1: 10, maxD1: 10, p2Cap: 10 },
  { t: 2, minD1: 11, maxD1: 11, p2Cap: 10 },
  { t: 1, minD1: 12, maxD1: 12, p2Cap: 10 },
];

function solveFacelets(facelets: string): string {
  const s0 = facelets.trim();
  const c0 = parseFacelets(s0);
  if (isSolvedCubie(c0)) return '';

  const s1 = rotateFacelets(s0), c1 = parseFacelets(s1);
  const s2 = rotateFacelets(s1), c2 = parseFacelets(s2);
  const baseCubies: { c: Cubie; axis: number; inv: boolean }[] = [
    { c: c0, axis: 0, inv: false },
    { c: c1, axis: 1, inv: false },
    { c: c2, axis: 2, inv: false },
    { c: invertCubie(c0), axis: 0, inv: true },
    { c: invertCubie(c1), axis: 1, inv: true },
    { c: invertCubie(c2), axis: 2, inv: true },
  ];

  totalWork = 0;
  bestMoves = [];
  bestLen = 999;
  stopEarly = false;
  curSuffix = [];
  curPairIdx = -1;

  const runT0 = (c: Cubie, minD1: number, maxD1: number): void => {
    curPairIdx = -1;
    const sl = getSlice(c.ep), fl = getFlip(c.eo);
    const fse = fsClass[(sl << 11) | fl];
    const cls = fse >>> 4, sym = fse & 15;
    const tSym = twistConj[(getTwist(c.co) << 4) | sym];
    const h = getP1Full(cls * N_TWIST + tSym);
    const lo = h > minD1 ? h : minD1;
    const hi = Math.min(maxD1, bestLen - 1);
    if (lo > hi) return;
    cpStack[0] = encodePerm8(c.cp);
    ssStack[0] = getSliceSorted(c.ep);
    curEp = c.ep;
    for (let d1 = lo; d1 <= hi; d1++) {
      if (totalWork >= sliceLimit || stopEarly || d1 >= bestLen) break;
      curD1 = d1;
      validPly = 0;
      searchP1Sym(cls, tSym, sym, d1, 0, 6);
    }
  };

  // Stage 1: Fast guaranteed fallback across all 6 orientations
  for (const cap of [10, 12, 18]) {
    maxP2Cap = cap;
    sliceLimit = totalWork + 2_000_000;
    for (let d1 = 0; d1 <= 12 && bestLen === 999; d1++) {
      for (let oi = 0; oi < 6 && bestLen === 999; oi++) {
        curAxis = baseCubies[oi].axis;
        curInv = baseCubies[oi].inv;
        runT0(baseCubies[oi].c, d1, d1);
      }
    }
    if (bestLen < 999) break;
  }
  if (bestLen === 999) {
    maxP2Cap = 18;
    curAxis = 0;
    curInv = false;
    sliceLimit = totalWork + 1_000_000_000;
    runT0(baseCubies[0].c, 0, 12);
  }
  if (stopEarly) return bestMoves.map((m) => MOVE_NAMES[m]).join(' ');

  // Stage 2: Complete search of L1 <= 12 across t = 0..5 (with 2x F2-pair collapse)
  for (const tk of STAGE2_TASKS) {
    if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) continue;
    maxP2Cap = tk.p2Cap;
    curSuffix = new Array<number>(tk.t);
    for (let oi = 0; oi < 6; oi++) {
      if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) break;
      const share = Math.max(1, Math.floor((WORK_BUDGET - totalWork) / (6 - oi)));
      sliceLimit = totalWork + share;
      curAxis = baseCubies[oi].axis;
      curInv = baseCubies[oi].inv;
      if (tk.t === 0) runT0(baseCubies[oi].c, tk.minD1, tk.maxD1);
      else dfsSuffixPaired(baseCubies[oi].c, 0, tk.t, tk.minD1, tk.maxD1, 6);
    }
  }

  // Stage 3: Distribute remaining budget evenly across L1 = 13 paired slices (t = 5, 4, 3, 2, 1)
  if (!stopEarly && bestLen > 15 && totalWork < WORK_BUDGET) {
    for (let ti = 0; ti < STAGE3_TASKS.length; ti++) {
      const tk = STAGE3_TASKS[ti];
      if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) continue;
      maxP2Cap = tk.p2Cap;
      curSuffix = new Array<number>(tk.t);
      for (let oi = 0; oi < 6; oi++) {
        if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) break;
        const remSlices = (STAGE3_TASKS.length - 1 - ti) * 6 + (6 - oi);
        const share = Math.max(1, Math.floor((WORK_BUDGET - totalWork) / remSlices));
        sliceLimit = totalWork + share;
        curAxis = baseCubies[oi].axis;
        curInv = baseCubies[oi].inv;
        dfsSuffixPaired(baseCubies[oi].c, 0, tk.t, tk.minD1, tk.maxD1, 6);
      }
    }
  }

  return bestMoves.map((m) => MOVE_NAMES[m]).join(' ');
}

initTables();

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8');
  const sol = solveFacelets(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), sol + '\n');
}
