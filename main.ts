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
const M_HAS_EO = new Uint8Array(18);
const M_HAS_CO = new Uint8Array(18);
const FACE_C_CYC = new Uint8Array(6 * 4);
const FACE_E_CYC = new Uint8Array(6 * 4);
const M_CO_C = new Uint8Array(18 * 4);
const PAIR_SLICE_E = new Uint8Array(4 * 4);
const PAIR_EO_E = new Uint8Array(4 * 4);
const BIT_OF_POS = new Uint16Array(12);
for (let i = 0; i < 11; i++) BIT_OF_POS[i] = 1 << (10 - i);
BIT_OF_POS[11] = 0;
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
    let anyEo = 0, anyCo = 0;
    for (let i = 0; i < 12; i++) if (eo[i]) anyEo = 1;
    for (let i = 0; i < 8; i++) if (co[i]) anyCo = 1;
    M_HAS_EO[m] = anyEo;
    M_HAS_CO[m] = anyCo;
    if (anyCo) {
      let i1 = 0, i2 = 2;
      for (let c = 0; c < 8; c++) {
        if (co[c] === 1) M_CO_C[m * 4 + i1++] = c;
        else if (co[c] === 2) M_CO_C[m * 4 + i2++] = c;
      }
    }
    if (p === 0) {
      // Extract exact 4-cycle c0 -> c1 -> c2 -> c3 -> c0 under cp[c] = M_CP[f*3][c]
      let c0 = 0;
      while (cp[c0] === c0) c0++;
      const c1 = cp[c0], c2 = cp[c1], c3 = cp[c2];
      FACE_C_CYC[f * 4] = c0; FACE_C_CYC[f * 4 + 1] = c1; FACE_C_CYC[f * 4 + 2] = c2; FACE_C_CYC[f * 4 + 3] = c3;
      let e0 = 0;
      while (ep[e0] === e0) e0++;
      const e1 = ep[e0], e2 = ep[e1], e3 = ep[e2];
      FACE_E_CYC[f * 4] = e0; FACE_E_CYC[f * 4 + 1] = e1; FACE_E_CYC[f * 4 + 2] = e2; FACE_E_CYC[f * 4 + 3] = e3;
    }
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
for (let pi = 0; pi < 4; pi++) {
  const m = PAIR_CW[pi];
  const epb = m * 12;
  let si = 0, ei = 0;
  for (let e = 0; e < 12; e++) {
    if (M_EP[epb + e] >= 8) PAIR_SLICE_E[pi * 4 + si++] = e;
    if (M_EO[epb + e]) PAIR_EO_E[pi * 4 + ei++] = e;
  }
}

const CNK: number[][] = Array.from({ length: 13 }, () => new Array<number>(5).fill(0));
for (let n = 0; n <= 12; n++) {
  CNK[n][0] = 1;
  for (let k = 1; k <= 4 && k <= n; k++) CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k];
}
const CNK_FLAT = new Uint16Array(13 * 5);
for (let n = 0; n <= 12; n++) for (let k = 0; k <= 4; k++) CNK_FLAT[n * 5 + k] = CNK[n][k];
const MASK12_TO_SLICE = new Uint16Array(4096);
for (let mask = 0; mask < 4096; mask++) {
  let c = 0, k = 0;
  for (let i = 11; i >= 0; i--) {
    if (mask & (1 << i)) {
      k++;
      if (k <= 4) c += CNK_FLAT[(11 - i) * 5 + k];
    }
  }
  MASK12_TO_SLICE[mask] = c;
}
const twistAdd1 = new Uint16Array(8 * 2187);
const twistAdd2 = new Uint16Array(8 * 2187);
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

const POP8 = new Uint8Array(256);
const NTH_BIT8 = new Uint8Array(256 * 8);
for (let m = 0; m < 256; m++) {
  let cnt = 0;
  for (let b = 0; b < 8; b++) {
    if (m & (1 << b)) {
      NTH_BIT8[(m << 3) | cnt] = b;
      cnt++;
    }
  }
  POP8[m] = cnt;
}

function encodePerm8(arr: Uint8Array): number {
  let code = 0, used = 0;
  const v0 = arr[0]; code = v0; used = 1 << v0;
  const v1 = arr[1]; code = code * 7 + (v1 - POP8[used & ((1 << v1) - 1)]); used |= 1 << v1;
  const v2 = arr[2]; code = code * 6 + (v2 - POP8[used & ((1 << v2) - 1)]); used |= 1 << v2;
  const v3 = arr[3]; code = code * 5 + (v3 - POP8[used & ((1 << v3) - 1)]); used |= 1 << v3;
  const v4 = arr[4]; code = code * 4 + (v4 - POP8[used & ((1 << v4) - 1)]); used |= 1 << v4;
  const v5 = arr[5]; code = code * 3 + (v5 - POP8[used & ((1 << v5) - 1)]); used |= 1 << v5;
  const v6 = arr[6]; return code * 2 + (v6 - POP8[used & ((1 << v6) - 1)]);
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
  let avail = 255;
  for (let i = 0; i < 8; i++) {
    const v = NTH_BIT8[(avail << 3) | DEC8[i]];
    out[i] = v;
    avail ^= 1 << v;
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
const symInvMoveT = new Uint8Array(16 * 18);
const twistConj = new Uint16Array(N_TWIST * 16);
const fsClass = new Int32Array(N_SLICE * N_FLIP);
const fsMove = new Int32Array(N_FS * 18);
const fsSelfSym = new Uint16Array(N_FS);
// Compact 18-bit move bitmasks: [i*2] = downMask | (minDist << 18), [i*2+1] = leMask
const fsMasks = new Int32Array(N_FS * 2);
const twMasks = new Int32Array(N_TWIST * 2);

// Phase 1 pruning: exact up to depth 8 (93.75% of states are >= 9), using 2x 17.6MB bitsets + 1MB L2 Bloom + 1MB L2 hash
const p1Le8Bits = new Uint32Array((N_P1_STATES + 31) >>> 5);
const p1Le7Bits = new Uint32Array((N_P1_STATES + 31) >>> 5);
const B7_BITS = 23; // 2^23 bits = 1 MB L2-resident Bloom filter (9.6% fill for 851k states -> 90.4% DRAM miss rejection)
const p1Le7Bloom = new Uint32Array(1 << (B7_BITS - 5));
const H6_BITS = 18;
const H6_SIZE = 1 << H6_BITS;
const H6_MASK = H6_SIZE - 1;
const p1Le6Hash = new Int32Array(H6_SIZE);
let D1_CLS = 0;
let D1_T = 0;
let D1_FSE_KEY = 0;
const D1_GOAL_M1 = new Uint8Array(16);
const D1_GOAL_M2 = new Uint8Array(16);
const D1_GOAL_FACE = new Uint8Array(16);

// Phase 2 pruning tables
const pruneCpSp = new Uint8Array(N_PERM8 * N_PERM4);
const pruneEpSp = new Uint8Array(N_PERM8 * N_PERM4);
// Lossless Phase-2 corner lower bounds at rem = 0, 2, 3 (indices 0..3 = F2-paired, 4 = unpaired)
const cpD0Tbl: Uint8Array[] = new Array(5);
const cpD2Tbl: Uint8Array[] = new Array(5);
const cpD3Tbl: Uint8Array[] = new Array(5);

// Allowed move lists by lastFace (0..5, or 6 = none)
const MOVE_FACE = new Uint8Array([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5]);
const P1_NEXT: Uint8Array[] = new Array(7);
const P1_LAST: Uint8Array[] = new Array(7);
const P1_M_LIST: Uint8Array[] = new Array(16 * 7);
const P1_MC_LIST: Uint8Array[] = new Array(16 * 7);
const P1_VALID_MC_MASK = new Int32Array(16 * 7);
const P2_NEXT: Uint8Array[] = new Array(7);
const P2_FIRST: Uint8Array[] = new Array(7);
const SUFFIX_PAIRS: Uint8Array[] = new Array(7);

function hashInsertLe6(stateIdx: number, dist: number): void {
  let slot = Math.imul(stateIdx, 2654435761) >>> (32 - H6_BITS);
  const key = stateIdx << 3;
  while (true) {
    const v = p1Le6Hash[slot];
    if (v === 0) {
      p1Le6Hash[slot] = key | dist;
      return;
    }
    if ((v & ~7) === key) return;
    slot = (slot + 1) & H6_MASK;
  }
}

function lookupLe6(stateIdx: number): number {
  if (stateIdx === 0) return 0;
  let slot = Math.imul(stateIdx, 2654435761) >>> (32 - H6_BITS);
  const key = stateIdx << 3;
  while (true) {
    const v = p1Le6Hash[slot];
    if (v === 0) return 7;
    if ((v & ~7) === key) return v & 7;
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
    for (let pos = 0; pos < 7; pos++) {
      const old = co[pos];
      co[pos] = old === 2 ? 0 : old + 1;
      twistAdd1[pos * N_TWIST + t] = getTwist(co);
      co[pos] = old === 0 ? 2 : old - 1;
      twistAdd2[pos * N_TWIST + t] = getTwist(co);
      co[pos] = old;
    }
    twistAdd1[7 * N_TWIST + t] = t;
    twistAdd2[7 * N_TWIST + t] = t;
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
      for (let p = 0; p < 3; p++) {
        const m = f * 3 + p;
        const mc = nf * 3 + (mir ? 2 - p : p);
        symMoveT[s * 18 + m] = mc;
        symInvMoveT[s * 18 + mc] = m;
      }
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

  // Phase 1 BFS: exact depths 0..6 in p1Le6Hash, depth <= 7 in p1Le7Bits (+ p1Le7Bloom), depth <= 8 in p1Le8Bits
  p1Le7Bits[0] = 1;
  p1Le8Bits[0] = 1;
  p1Le7Bloom[0] = 1;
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
          const bh = Math.imul(nst, 2654435761) >>> (32 - B7_BITS);
          p1Le7Bloom[bh >>> 5] |= 1 << (bh & 31);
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
                  const sbh = Math.imul(snst, 2654435761) >>> (32 - B7_BITS);
                  p1Le7Bloom[sbh >>> 5] |= 1 << (sbh & 31);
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

  // Precompute symmetry-translated P1 move lists, 18-bit valid move masks & depth-1 goal moves
  for (let s = 0; s < 16; s++) {
    const sBase = s * 18;
    for (let lf = 0; lf <= 6; lf++) {
      const mArr = P1_NEXT[lf];
      const mcArr = new Uint8Array(mArr.length);
      let vmask = 0;
      for (let i = 0; i < mArr.length; i++) {
        const mc = symMoveT[sBase + mArr[i]];
        mcArr[i] = mc;
        vmask |= 1 << mc;
      }
      P1_M_LIST[s * 7 + lf] = mArr;
      P1_MC_LIST[s * 7 + lf] = mcArr;
      P1_VALID_MC_MASK[s * 7 + lf] = vmask;
    }
    let found = 0;
    const d1FsBase = D1_CLS * 18;
    const d1TBase = D1_T * 18;
    for (let i = 0; i < P1_LAST[6].length; i++) {
      const m = P1_LAST[6][i];
      const mc = symMoveT[sBase + m];
      const fse = fsMove[d1FsBase + mc];
      if ((fse >>> 4) !== 0) continue;
      if (twistConj[(twistMove[d1TBase + mc] << 4) | (fse & 15)] !== 0) continue;
      if (found === 0) {
        D1_GOAL_M1[s] = m;
        D1_GOAL_FACE[s] = MOVE_FACE[m];
      } else {
        D1_GOAL_M2[s] = m;
      }
      found++;
    }
    if (found !== 2) throw new Error('D1 goal move table error');
  }

  // Exact FlipSlice lower bound (0..9) packed into bits 20..23 of fsMove & fsClass
  const fsMinDist = new Uint8Array(N_FS).fill(255);
  const qFs = new Int32Array(N_FS);
  let hFs = 0, tFs = 0;
  fsMinDist[0] = 0;
  qFs[tFs++] = 0;
  while (hFs < tFs) {
    const c = qFs[hFs++];
    const nd = fsMinDist[c] + 1;
    const base = c * 18;
    for (let m = 0; m < 18; m++) {
      const nc = fsMove[base + m] >>> 4;
      if (fsMinDist[nc] === 255) {
        fsMinDist[nc] = nd;
        qFs[tFs++] = nc;
      }
    }
  }
  for (let c = 0; c < N_FS; c++) {
    const fd = fsMinDist[c];
    const base = c * 18;
    let dMask = 0, leMask = 0;
    for (let m = 0; m < 18; m++) {
      const v = fsMove[base + m];
      const nd = fsMinDist[v >>> 4];
      fsMove[base + m] = (nd << 20) | v;
      if (nd < fd) dMask |= 1 << m;
      if (nd <= fd) leMask |= 1 << m;
    }
    fsMasks[c << 1] = dMask | (fd << 18);
    fsMasks[(c << 1) | 1] = leMask;
  }
  for (let i = 0; i < fsClass.length; i++) {
    const v = fsClass[i];
    fsClass[i] = (fsMinDist[v >>> 4] << 20) | v;
  }
  D1_FSE_KEY = (1 << 20) | (D1_CLS << 4);

  // Exact Twist lower bound (0..6) & 18-bit move bitmasks
  const twMinDist = new Uint8Array(N_TWIST).fill(255);
  const qTw = new Int32Array(N_TWIST);
  let hTw = 0, tTw = 0;
  twMinDist[0] = 0;
  qTw[tTw++] = 0;
  while (hTw < tTw) {
    const t = qTw[hTw++];
    const nd = twMinDist[t] + 1;
    const base = t * 18;
    for (let m = 0; m < 18; m++) {
      const nt = twistMove[base + m];
      if (twMinDist[nt] === 255) {
        twMinDist[nt] = nd;
        qTw[tTw++] = nt;
      }
    }
  }
  for (let t = 0; t < N_TWIST; t++) {
    const td = twMinDist[t];
    const base = t * 18;
    let dMask = 0, leMask = 0;
    for (let m = 0; m < 18; m++) {
      const v = twistMove[base + m];
      const nd = twMinDist[v];
      twistMove[base + m] = (nd << 12) | v;
      if (nd < td) dMask |= 1 << m;
      if (nd <= td) leMask |= 1 << m;
    }
    twMasks[t << 1] = dMask | (td << 18);
    twMasks[(t << 1) | 1] = leMask;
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

  // Build exact cp lower bounds at rem = 0, 1, 2, 3 (pre-paired for F2 suffix collapse)
  const cpD0 = new Uint8Array(N_PERM8);
  for (let cp = 0; cp < N_PERM8; cp++) {
    let mn = 255;
    const b = cp * 24;
    for (let sp = 0; sp < 24; sp++) {
      const v = pruneCpSp[b + sp];
      if (v < mn) mn = v;
    }
    cpD0[cp] = mn;
  }
  const nonG1Arr = P1_LAST[6];
  const cpD1 = new Uint8Array(N_PERM8);
  for (let cp = 0; cp < N_PERM8; cp++) {
    let mn = 255;
    const b = cp * 18;
    for (let i = 0; i < 8; i++) {
      const v = cpD0[cpMove18[b + nonG1Arr[i]]];
      if (v < mn) mn = v;
    }
    cpD1[cp] = mn;
  }
  const cpD2 = new Uint8Array(N_PERM8);
  for (let cp = 0; cp < N_PERM8; cp++) {
    let mn = 255;
    const b = cp * 18;
    for (let m = 0; m < 18; m++) {
      const v = cpD1[cpMove18[b + m]];
      if (v < mn) mn = v;
    }
    cpD2[cp] = mn;
  }
  const cpD3 = new Uint8Array(N_PERM8);
  for (let cp = 0; cp < N_PERM8; cp++) {
    let mn = 255;
    const b = cp * 18;
    for (let m = 0; m < 18; m++) {
      const v = cpD2[cpMove18[b + m]];
      if (v < mn) mn = v;
    }
    cpD3[cp] = mn;
  }
  cpD0Tbl[4] = cpD0;
  cpD2Tbl[4] = cpD2;
  cpD3Tbl[4] = cpD3;
  for (let pi = 0; pi < 4; pi++) {
    const off = pi * N_PERM8;
    const d0p = new Uint8Array(N_PERM8);
    const d2p = new Uint8Array(N_PERM8);
    const d3p = new Uint8Array(N_PERM8);
    for (let cp = 0; cp < N_PERM8; cp++) {
      const cp2 = leftF2Cp[off + cp];
      d0p[cp] = cpD0[cp] < cpD0[cp2] ? cpD0[cp] : cpD0[cp2];
      d2p[cp] = cpD2[cp] < cpD2[cp2] ? cpD2[cp] : cpD2[cp2];
      d3p[cp] = cpD3[cp] < cpD3[cp2] ? cpD3[cp] : cpD3[cp2];
    }
    cpD0Tbl[pi] = d0p;
    cpD2Tbl[pi] = d2p;
    cpD3Tbl[pi] = d3p;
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
const WORK_BUDGET = 32_000_000;
const T0_D12_ORIENT_CAP = 1_200_000;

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
const sufInvCp = new Uint8Array(8);
const sufInvEp = new Uint8Array(12);

let totalWork = 0;
let sliceLimit = 0;
let bestMoves: number[] = [];
let bestLen = 999;
let stopEarly = false;
let curAxis = 0;
let curInv = false;
let curD1 = 0;
let curL1 = 0;
let curSuffix: number[] = [];
let curPairIdx = -1;
let curCpD0: Uint8Array = new Uint8Array(0);
let curCpD2: Uint8Array = new Uint8Array(0);
let curCpD3: Uint8Array = new Uint8Array(0);
let curEp = new Uint8Array(12);
let validCpPly = 0;
let validSsPly = 0;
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

function evalLeafCp(cp: number): void {
  const d1 = curD1;
  let maxP2 = bestLen - 1 - curL1;
  if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
  if (maxP2 < 0) return;

  while (validSsPly < d1) {
    ssStack[validSsPly + 1] = ssMove18[ssStack[validSsPly] * 18 + p1Moves[validSsPly]];
    validSsPly++;
  }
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
  const lastP1Face = d1 > 0 ? MOVE_FACE[p1Moves[d1 - 1]] : 6;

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
      maxP2 = bestLen - 1 - curL1;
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

function evalLeaf(): void {
  totalWork += 2;
  const d1 = curD1;
  let maxP2 = bestLen - 1 - curL1;
  if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
  if (maxP2 < 0) return;
  while (validCpPly < d1) {
    cpStack[validCpPly + 1] = cpMove18[cpStack[validCpPly] * 18 + p1Moves[validCpPly]];
    validCpPly++;
  }
  const cp = cpStack[d1];
  if (curCpD0[cp] > maxP2) return;
  evalLeafCp(cp);
}

function searchP1Rem2(cls: number, tSym: number, sym: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  let maxP2 = bestLen - 1 - curL1;
  if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
  if (maxP2 < 0) return;

  while (validCpPly < ply) {
    cpStack[validCpPly + 1] = cpMove18[cpStack[validCpPly] * 18 + p1Moves[validCpPly]];
    validCpPly++;
  }
  const cp0 = cpStack[ply];
  if (maxP2 <= 7 && curCpD2[cp0] > maxP2) {
    totalWork += 2;
    return;
  }

  let mask = P1_VALID_MC_MASK[sym * 7 + lastFace];
  const fIdx = cls << 1;
  const f0 = fsMasks[fIdx];
  const fd = f0 >>> 18;
  if (fd > 1) mask &= f0;
  else if (fd === 1) mask &= fsMasks[fIdx | 1];
  const tIdx = tSym << 1;
  const t0 = twMasks[tIdx];
  const td = t0 >>> 18;
  if (td > 1) mask &= t0;
  else if (td === 1) mask &= twMasks[tIdx | 1];
  totalWork += 2;
  if (mask === 0) return;

  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const symBase = sym * 18;
  const cp0Base = cp0 * 18;
  const cD0 = curCpD0;

  while (mask !== 0) {
    const bit = mask & -mask;
    mask ^= bit;
    const mc = 31 - Math.clz32(bit);
    totalWork += 1;
    const fse = fsMove[fsBase + mc];
    if ((fse & 0xfffffff0) !== D1_FSE_KEY) continue;
    const sStep = fse & 15;
    if (twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep] !== D1_T) continue;
    const m = symInvMoveT[symBase + mc];
    const f = MOVE_FACE[m];
    const nsym = symMult[(sStep << 4) | sym];
    const gf = D1_GOAL_FACE[nsym];
    if (gf === f || gf === f - 3) continue;

    const cp1Base = cpMove18[cp0Base + m] * 18;
    const m1 = D1_GOAL_M1[nsym];
    const m2 = D1_GOAL_M2[nsym];
    let mSet = false;

    totalWork += 2;
    const cpL1 = cpMove18[cp1Base + m1];
    if (cD0[cpL1] <= maxP2) {
      p1Moves[ply] = m;
      p1Moves[ply + 1] = m1;
      if (validSsPly > ply) validSsPly = ply;
      mSet = true;
      evalLeafCp(cpL1);
      if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
      maxP2 = bestLen - 1 - curL1;
      if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
      if (maxP2 < 0) return;
    }

    totalWork += 2;
    const cpL2 = cpMove18[cp1Base + m2];
    if (cD0[cpL2] <= maxP2) {
      if (!mSet) {
        p1Moves[ply] = m;
        if (validSsPly > ply) validSsPly = ply;
      } else if (validSsPly > ply + 1) {
        validSsPly = ply + 1;
      }
      p1Moves[ply + 1] = m2;
      evalLeafCp(cpL2);
      if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
      maxP2 = bestLen - 1 - curL1;
      if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
      if (maxP2 < 0) return;
    }
  }
}

function searchP1Rem3(cls: number, tSym: number, sym: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  let maxP2 = bestLen - 1 - curL1;
  if (maxP2 > maxP2Cap) maxP2 = maxP2Cap;
  if (maxP2 <= 4) {
    while (validCpPly < ply) {
      cpStack[validCpPly + 1] = cpMove18[cpStack[validCpPly] * 18 + p1Moves[validCpPly]];
      validCpPly++;
    }
    if (curCpD3[cpStack[ply]] > maxP2) {
      totalWork += 2;
      return;
    }
  }

  let mask = P1_VALID_MC_MASK[sym * 7 + lastFace];
  const fIdx = cls << 1;
  const f0 = fsMasks[fIdx];
  const fd = f0 >>> 18;
  if (fd > 2) mask &= f0;
  else if (fd === 2) mask &= fsMasks[fIdx | 1];
  const tIdx = tSym << 1;
  const t0 = twMasks[tIdx];
  const td = t0 >>> 18;
  if (td > 2) mask &= t0;
  else if (td === 2) mask &= twMasks[tIdx | 1];
  totalWork += 2;
  if (mask === 0) return;

  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const symBase = sym * 18;

  while (mask !== 0) {
    const bit = mask & -mask;
    mask ^= bit;
    const mc = 31 - Math.clz32(bit);
    totalWork += 2;
    const fse = fsMove[fsBase + mc];
    const ncls = (fse >>> 4) & 0xffff;
    const sStep = fse & 15;
    const nt = twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep];
    const idx = ncls * N_TWIST + nt;
    if (idx !== 0) {
      let slot = Math.imul(idx, 2654435761) >>> (32 - H6_BITS);
      const key = idx << 3;
      let d = 7;
      while (true) {
        const v = p1Le6Hash[slot];
        if (v === 0) break;
        if ((v & ~7) === key) {
          d = v & 7;
          break;
        }
        slot = (slot + 1) & H6_MASK;
      }
      if (d > 2) continue;
    }
    const m = symInvMoveT[symBase + mc];
    p1Moves[ply] = m;
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    searchP1Rem2(ncls, nt, symMult[(sStep << 4) | sym], ply + 1, MOVE_FACE[m]);
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
  }
}

function searchP1Le6(cls: number, tSym: number, sym: number, rem: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  const nextRem = rem - 1;
  let mask = P1_VALID_MC_MASK[sym * 7 + lastFace];
  const fIdx = cls << 1;
  const f0 = fsMasks[fIdx];
  const fd = f0 >>> 18;
  if (fd > nextRem) mask &= f0;
  else if (fd === nextRem) mask &= fsMasks[fIdx | 1];
  const tIdx = tSym << 1;
  const t0 = twMasks[tIdx];
  const td = t0 >>> 18;
  if (td > nextRem) mask &= t0;
  else if (td === nextRem) mask &= twMasks[tIdx | 1];
  totalWork += 2;
  if (mask === 0) return;

  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const symBase = sym * 18;

  while (mask !== 0) {
    const bit = mask & -mask;
    mask ^= bit;
    const mc = 31 - Math.clz32(bit);
    totalWork += 2;
    const fse = fsMove[fsBase + mc];
    const ncls = (fse >>> 4) & 0xffff;
    const sStep = fse & 15;
    const nt = twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep];
    const idx = ncls * N_TWIST + nt;
    if (idx !== 0) {
      let slot = Math.imul(idx, 2654435761) >>> (32 - H6_BITS);
      const key = idx << 3;
      let d = 7;
      while (true) {
        const v = p1Le6Hash[slot];
        if (v === 0) break;
        if ((v & ~7) === key) {
          d = v & 7;
          break;
        }
        slot = (slot + 1) & H6_MASK;
      }
      if (d > nextRem) continue;
    }
    const m = symInvMoveT[symBase + mc];
    p1Moves[ply] = m;
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    if (nextRem === 3) {
      searchP1Rem3(ncls, nt, symMult[(sStep << 4) | sym], ply + 1, MOVE_FACE[m]);
    } else {
      searchP1Le6(ncls, nt, symMult[(sStep << 4) | sym], nextRem, ply + 1, MOVE_FACE[m]);
    }
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
  }
}

function searchP1Rem8(cls: number, tSym: number, sym: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  let mask = P1_VALID_MC_MASK[sym * 7 + lastFace];
  const fIdx = cls << 1;
  const f0 = fsMasks[fIdx];
  const fd = f0 >>> 18;
  if (fd > 7) mask &= f0;
  else if (fd === 7) mask &= fsMasks[fIdx | 1];
  totalWork += 2;
  if (mask === 0) return;

  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const symBase = sym * 18;

  while (mask !== 0) {
    const bit = mask & -mask;
    mask ^= bit;
    const mc = 31 - Math.clz32(bit);
    totalWork += 2;
    const fse = fsMove[fsBase + mc];
    const ncls = (fse >>> 4) & 0xffff;
    const sStep = fse & 15;
    const nt = twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep];
    const idx = ncls * N_TWIST + nt;
    const bh = Math.imul(idx, 2654435761) >>> (32 - B7_BITS);
    if ((p1Le7Bloom[bh >>> 5] & (1 << (bh & 31))) === 0) continue;
    if ((p1Le7Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
    const m = symInvMoveT[symBase + mc];
    p1Moves[ply] = m;
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    searchP1Le6(ncls, nt, symMult[(sStep << 4) | sym], 7, ply + 1, MOVE_FACE[m]);
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
  }
}

function searchP1Rem9(cls: number, tSym: number, sym: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  const listIdx = sym * 7 + lastFace;
  const mcList = P1_MC_LIST[listIdx];
  const mList = P1_M_LIST[listIdx];
  const nMoves = mcList.length;
  totalWork += nMoves * 2;
  const fsBase = cls * 18;
  const tBase = tSym * 18;

  for (let i = 0; i < nMoves; i++) {
    const mc = mcList[i];
    const fse = fsMove[fsBase + mc];
    if ((fse >>> 20) > 8) continue;
    const ncls = (fse >>> 4) & 0xffff;
    const sStep = fse & 15;
    const nt = twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep];
    const idx = ncls * N_TWIST + nt;
    if ((p1Le8Bits[idx >>> 5] & (1 << (idx & 31))) === 0) continue;
    const m = mList[i];
    p1Moves[ply] = m;
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    searchP1Rem8(ncls, nt, symMult[(sStep << 4) | sym], ply + 1, MOVE_FACE[m]);
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
  }
}

function searchP1High(cls: number, tSym: number, sym: number, rem: number, ply: number, lastFace: number): void {
  if (totalWork >= sliceLimit || stopEarly) return;
  const listIdx = sym * 7 + lastFace;
  const mcList = P1_MC_LIST[listIdx];
  const mList = P1_M_LIST[listIdx];
  const nMoves = mcList.length;
  totalWork += nMoves * 2;
  const fsBase = cls * 18;
  const tBase = tSym * 18;
  const nextRem = rem - 1;

  for (let i = 0; i < nMoves; i++) {
    const mc = mcList[i];
    const fse = fsMove[fsBase + mc];
    const ncls = (fse >>> 4) & 0xffff;
    const sStep = fse & 15;
    const nt = twistConj[((twistMove[tBase + mc] & 4095) << 4) | sStep];
    const m = mList[i];
    p1Moves[ply] = m;
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    if (nextRem === 9) {
      searchP1Rem9(ncls, nt, symMult[(sStep << 4) | sym], ply + 1, MOVE_FACE[m]);
    } else {
      searchP1High(ncls, nt, symMult[(sStep << 4) | sym], nextRem, ply + 1, MOVE_FACE[m]);
    }
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
  }
}

function searchP1Sym(cls: number, tSym: number, sym: number, rem: number, ply: number, lastFace: number): void {
  if (rem === 0) {
    evalLeaf();
  } else if (rem === 1) {
    if (cls !== D1_CLS || tSym !== D1_T) return;
    const gf = D1_GOAL_FACE[sym];
    if (lastFace < 6 && (gf === lastFace || gf === lastFace - 3)) return;
    p1Moves[ply] = D1_GOAL_M1[sym];
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    evalLeaf();
    if (totalWork >= sliceLimit || stopEarly || curL1 >= bestLen) return;
    p1Moves[ply] = D1_GOAL_M2[sym];
    if (validCpPly > ply) validCpPly = ply;
    if (validSsPly > ply) validSsPly = ply;
    evalLeaf();
  } else if (rem === 2) {
    searchP1Rem2(cls, tSym, sym, ply, lastFace);
  } else if (rem === 3) {
    searchP1Rem3(cls, tSym, sym, ply, lastFace);
  } else if (rem <= 7) {
    searchP1Le6(cls, tSym, sym, rem, ply, lastFace);
  } else if (rem === 8) {
    searchP1Rem8(cls, tSym, sym, ply, lastFace);
  } else if (rem === 9) {
    searchP1Rem9(cls, tSym, sym, ply, lastFace);
  } else {
    searchP1High(cls, tSym, sym, rem, ply, lastFace);
  }
}

let curRootStart = 0;
let curRootEnd = 18;

function dfsSuffixPairedRec(
  curFlip: number,
  curTwist: number,
  depth: number,
  targetT: number,
  minD1: number,
  maxD1: number,
  lastFace: number
): void {
  if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
  if (depth === targetT - 1) {
    const pairs = SUFFIX_PAIRS[lastFace];
    const pStart = depth === 0 ? curRootStart : 0;
    const pEnd = depth === 0 ? (curRootEnd < pairs.length ? curRootEnd : pairs.length) : pairs.length;
    totalWork += (pEnd - pStart) * 5;
    let hiCap = maxD1;
    const lim = bestLen - 1 - targetT;
    if (lim < hiCap) hiCap = lim;
    if (hiCap < minD1) return;

    for (let i = pStart; i < pEnd; i++) {
      const pi = pairs[i];
      const m = PAIR_CW[pi];
      const po = pi * 4;
      const mask12 = (1 << sufInvEp[PAIR_SLICE_E[po]]) |
                     (1 << sufInvEp[PAIR_SLICE_E[po + 1]]) |
                     (1 << sufInvEp[PAIR_SLICE_E[po + 2]]) |
                     (1 << sufInvEp[PAIR_SLICE_E[po + 3]]);
      const sl = MASK12_TO_SLICE[mask12];
      let fl = curFlip;
      if (M_HAS_EO[m]) {
        fl ^= BIT_OF_POS[sufInvEp[PAIR_EO_E[po]]] ^
              BIT_OF_POS[sufInvEp[PAIR_EO_E[po + 1]]] ^
              BIT_OF_POS[sufInvEp[PAIR_EO_E[po + 2]]] ^
              BIT_OF_POS[sufInvEp[PAIR_EO_E[po + 3]]];
      }
      const fse = fsClass[(sl << 11) | fl];
      if ((fse >>> 20) > hiCap) continue;

      const mo = m * 4;
      let tw = twistAdd1[sufInvCp[M_CO_C[mo]] * N_TWIST + curTwist];
      tw = twistAdd1[sufInvCp[M_CO_C[mo + 1]] * N_TWIST + tw];
      tw = twistAdd2[sufInvCp[M_CO_C[mo + 2]] * N_TWIST + tw];
      tw = twistAdd2[sufInvCp[M_CO_C[mo + 3]] * N_TWIST + tw];

      const cls = (fse >>> 4) & 0xffff;
      const sym = fse & 15;
      const tSym = twistConj[(tw << 4) | sym];
      const idx = cls * N_TWIST + tSym;

      let h: number;
      if (hiCap <= 6) {
        h = lookupLe6(idx);
        if (h > hiCap) continue;
      } else if (hiCap === 7) {
        const bh = Math.imul(idx, 2654435761) >>> (32 - B7_BITS);
        if ((p1Le7Bloom[bh >>> 5] & (1 << (bh & 31))) === 0) continue;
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

      const cpb = m * 8, epb = m * 12;
      const lcp = leafCubie.cp, lep = leafCubie.ep;
      for (let c = 0; c < 8; c++) lcp[sufInvCp[c]] = M_CP[cpb + c];
      for (let e = 0; e < 12; e++) lep[sufInvEp[e]] = M_EP[epb + e];
      curPairIdx = pi;
      curCpD0 = cpD0Tbl[pi];
      curCpD2 = cpD2Tbl[pi];
      curCpD3 = cpD3Tbl[pi];
      cpStack[0] = encodePerm8(lcp);
      ssStack[0] = getSliceSorted(lep);
      curEp = lep;
      const lo = h > minD1 ? h : minD1;
      for (let d1 = lo; d1 <= hiCap; d1++) {
        if (totalWork >= sliceLimit || stopEarly || d1 + targetT >= bestLen) return;
        curD1 = d1;
        curL1 = d1 + targetT;
        validCpPly = 0;
        validSsPly = 0;
        searchP1Sym(cls, tSym, sym, d1, 0, 6);
        const newLim = bestLen - 1 - targetT;
        if (newLim < hiCap) hiCap = newLim;
      }
      if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
    }
    return;
  }

  const moves = P1_NEXT[lastFace];
  const mStart = depth === 0 ? curRootStart : 0;
  const mEnd = depth === 0 ? (curRootEnd < moves.length ? curRootEnd : moves.length) : moves.length;
  for (let i = mStart; i < mEnd; i++) {
    const m = moves[i];
    const f = MOVE_FACE[m];
    const p = m - f * 3;
    const fo = f * 4;
    const c0 = FACE_C_CYC[fo], c1 = FACE_C_CYC[fo + 1], c2 = FACE_C_CYC[fo + 2], c3 = FACE_C_CYC[fo + 3];
    const e0 = FACE_E_CYC[fo], e1 = FACE_E_CYC[fo + 1], e2 = FACE_E_CYC[fo + 2], e3 = FACE_E_CYC[fo + 3];

    let nFlip = curFlip;
    if (M_HAS_EO[m]) {
      nFlip ^= BIT_OF_POS[sufInvEp[e0]] ^ BIT_OF_POS[sufInvEp[e1]] ^ BIT_OF_POS[sufInvEp[e2]] ^ BIT_OF_POS[sufInvEp[e3]];
    }
    let nTwist = curTwist;
    if (M_HAS_CO[m]) {
      const mo = m * 4;
      nTwist = twistAdd1[sufInvCp[M_CO_C[mo]] * N_TWIST + nTwist];
      nTwist = twistAdd1[sufInvCp[M_CO_C[mo + 1]] * N_TWIST + nTwist];
      nTwist = twistAdd2[sufInvCp[M_CO_C[mo + 2]] * N_TWIST + nTwist];
      nTwist = twistAdd2[sufInvCp[M_CO_C[mo + 3]] * N_TWIST + nTwist];
    }

    const vc0 = sufInvCp[c0], vc1 = sufInvCp[c1], vc2 = sufInvCp[c2], vc3 = sufInvCp[c3];
    const ve0 = sufInvEp[e0], ve1 = sufInvEp[e1], ve2 = sufInvEp[e2], ve3 = sufInvEp[e3];
    if (p === 0) {
      sufInvCp[c1] = vc0; sufInvCp[c2] = vc1; sufInvCp[c3] = vc2; sufInvCp[c0] = vc3;
      sufInvEp[e1] = ve0; sufInvEp[e2] = ve1; sufInvEp[e3] = ve2; sufInvEp[e0] = ve3;
    } else if (p === 1) {
      sufInvCp[c0] = vc2; sufInvCp[c2] = vc0; sufInvCp[c1] = vc3; sufInvCp[c3] = vc1;
      sufInvEp[e0] = ve2; sufInvEp[e2] = ve0; sufInvEp[e1] = ve3; sufInvEp[e3] = ve1;
    } else {
      sufInvCp[c0] = vc1; sufInvCp[c1] = vc2; sufInvCp[c2] = vc3; sufInvCp[c3] = vc0;
      sufInvEp[e0] = ve1; sufInvEp[e1] = ve2; sufInvEp[e2] = ve3; sufInvEp[e3] = ve0;
    }

    curSuffix[targetT - 1 - depth] = m;
    dfsSuffixPairedRec(nFlip, nTwist, depth + 1, targetT, minD1, maxD1, f);

    sufInvCp[c0] = vc0; sufInvCp[c1] = vc1; sufInvCp[c2] = vc2; sufInvCp[c3] = vc3;
    sufInvEp[e0] = ve0; sufInvEp[e1] = ve1; sufInvEp[e2] = ve2; sufInvEp[e3] = ve3;
    if (totalWork >= sliceLimit || stopEarly || minD1 + targetT >= bestLen) return;
  }
}

function dfsSuffixPaired(baseC: Cubie, depth: number, targetT: number, minD1: number, maxD1: number, lastFace: number): void {
  const bcp = baseC.cp, bep = baseC.ep;
  for (let i = 0; i < 8; i++) sufInvCp[bcp[i]] = i;
  for (let i = 0; i < 12; i++) sufInvEp[bep[i]] = i;
  dfsSuffixPairedRec(getFlip(baseC.eo), getTwist(baseC.co), depth, targetT, minD1, maxD1, lastFace);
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
  { t: 5, minD1: 5, maxD1: 7,  p2Cap: 10 },
  { t: 0, minD1: 12, maxD1: 12, p2Cap: 10 },
];

const STAGE3_TASKS: readonly SearchTask[] = [
  { t: 2, minD1: 11, maxD1: 11, p2Cap: 10 },
  { t: 1, minD1: 12, maxD1: 12, p2Cap: 10 },
  { t: 3, minD1: 10, maxD1: 10, p2Cap: 10 },
  { t: 4, minD1: 9,  maxD1: 9,  p2Cap: 10 },
  { t: 5, minD1: 8,  maxD1: 8,  p2Cap: 10 },
];

const STAGE4_TASKS: readonly SearchTask[] = [
  { t: 2, minD1: 12, maxD1: 12, p2Cap: 10 },
  { t: 3, minD1: 11, maxD1: 11, p2Cap: 10 },
  { t: 4, minD1: 10, maxD1: 10, p2Cap: 10 },
  { t: 1, minD1: 13, maxD1: 13, p2Cap: 10 },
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
    curCpD0 = cpD0Tbl[4];
    curCpD2 = cpD2Tbl[4];
    curCpD3 = cpD3Tbl[4];
    const sl = getSlice(c.ep), fl = getFlip(c.eo);
    const fse = fsClass[(sl << 11) | fl];
    const cls = (fse >>> 4) & 0xffff, sym = fse & 15;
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
      curL1 = d1;
      validCpPly = 0;
      validSsPly = 0;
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

  // Stage 2: Complete search of L1 <= 12 across t = 0..5 (t=5 paired before capped unpaired t=0 d1=12)
  curRootStart = 0;
  curRootEnd = 18;
  const orientWork = new Float64Array(6);
  for (const tk of STAGE2_TASKS) {
    if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) continue;
    maxP2Cap = tk.p2Cap;
    curSuffix = new Array<number>(tk.t);
    const isT0D12 = tk.t === 0 && tk.minD1 === 12;
    for (let oi = 0; oi < 6; oi++) {
      if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) break;
      let share = Math.max(1, Math.floor((WORK_BUDGET - totalWork) / (6 - oi)));
      if (isT0D12 && share > T0_D12_ORIENT_CAP) share = T0_D12_ORIENT_CAP;
      sliceLimit = totalWork + share;
      curAxis = baseCubies[oi].axis;
      curInv = baseCubies[oi].inv;
      const w0 = totalWork;
      if (tk.t === 0) runT0(baseCubies[oi].c, tk.minD1, tk.maxD1);
      else dfsSuffixPaired(baseCubies[oi].c, 0, tk.t, tk.minD1, tk.maxD1, 6);
      if (tk.t >= 1 && tk.t <= 4 && tk.maxD1 + tk.t === 12) orientWork[oi] += totalWork - w0;
    }
  }

  // Stage 3: Two-pass disjoint half-slice search across L1 = 13 (fastest t first, cheapest orientations first)
  if (!stopEarly && bestLen > 15 && totalWork < WORK_BUDGET) {
    const oOrder = [0, 1, 2, 3, 4, 5].sort((a, b) => orientWork[a] - orientWork[b]);
    for (let pass = 0; pass < 2; pass++) {
      for (let ti = 0; ti < STAGE3_TASKS.length; ti++) {
        const tk = STAGE3_TASKS[ti];
        if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) continue;
        maxP2Cap = tk.p2Cap;
        curSuffix = new Array<number>(tk.t);
        if (tk.t === 1) {
          curRootStart = pass === 0 ? 0 : 2;
          curRootEnd = pass === 0 ? 2 : 4;
        } else {
          curRootStart = pass === 0 ? 0 : 9;
          curRootEnd = pass === 0 ? 9 : 18;
        }
        for (let k = 0; k < 6; k++) {
          const oi = oOrder[k];
          if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) break;
          const remSlices = (STAGE3_TASKS.length - 1 - ti) * 6 + (6 - k);
          const share = Math.max(1, Math.floor((WORK_BUDGET - totalWork) / remSlices));
          sliceLimit = totalWork + share;
          curAxis = baseCubies[oi].axis;
          curInv = baseCubies[oi].inv;
          dfsSuffixPaired(baseCubies[oi].c, 0, tk.t, tk.minD1, tk.maxD1, 6);
        }
      }
    }

    // Stage 4 overflow: L1 = 14 if all 30 L1 = 13 slices completed with budget remaining
    if (!stopEarly && bestLen > 15 && totalWork < WORK_BUDGET) {
      curRootStart = 0;
      curRootEnd = 18;
      for (let ti = 0; ti < STAGE4_TASKS.length; ti++) {
        const tk = STAGE4_TASKS[ti];
        if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) continue;
        maxP2Cap = tk.p2Cap;
        curSuffix = new Array<number>(tk.t);
        for (let k = 0; k < 6; k++) {
          const oi = oOrder[k];
          if (stopEarly || totalWork >= WORK_BUDGET || tk.minD1 + tk.t >= bestLen) break;
          const remSlices = (STAGE4_TASKS.length - 1 - ti) * 6 + (6 - k);
          const share = Math.max(1, Math.floor((WORK_BUDGET - totalWork) / remSlices));
          sliceLimit = totalWork + share;
          curAxis = baseCubies[oi].axis;
          curInv = baseCubies[oi].inv;
          dfsSuffixPaired(baseCubies[oi].c, 0, tk.t, tk.minD1, tk.maxD1, 6);
        }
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
