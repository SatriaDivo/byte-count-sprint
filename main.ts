// Byte Count Sprint — count every byte value in one file, print ascending.
//
// The harness runs this once per case, with only that case mounted: the bytes arrive at
// /input/<id>.in and the answer must land at /output/<id>.out. Standard input is closed and
// standard output is not read, so this program touches nothing else.
//
// The rank is CPU time, so the design is about the safest number of increments per input
// byte. One increment per BYTE is the obvious way; this does one increment per TWO bytes.
// A 65536-entry pair table is indexed by two bytes read as a big-endian 16-bit value:
//
//     pairs[(bytes[i] << 8) | bytes[i + 1]]++
//
// The byte counts are recovered at the end, in 65536 cheap iterations instead of millions of
// increments: each pair index splits into a high byte and a low byte, and both get the pair's
// count. Four such tables run side by side, so consecutive pairs never share a counter and
// the processor can retire several increments per cycle instead of serialising on one chain.
//
// Every detail the rules pin down is handled: all 256 values including NUL and 255, values
// that never occur are not printed, an empty input writes an empty file, cardinality is one
// line per present value as `value count` with LF after every line, CR and LF are ordinary
// bytes so CRLF is not special, counts are Uint32 and stay exact far past the 256 MiB bound,
// and a length that is not a multiple of the stride leaves a tail counted byte by byte.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const PAIRS = 65536;

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

/** Count one case and write its answer. */
function runCase(id: string): void {
  const bytes: Buffer = readFileSync(`${IN_DIR}/${id}.in`);
  const n = bytes.length;

  const a = new Uint32Array(PAIRS);
  const b = new Uint32Array(PAIRS);
  const c = new Uint32Array(PAIRS);
  const d = new Uint32Array(PAIRS);

  // four pairs per step, four independent chains
  const end = n - (n & 7);
  let i = 0;
  for (; i < end; i += 8) {
    a[(bytes[i] << 8) | bytes[i + 1]]++;
    b[(bytes[i + 2] << 8) | bytes[i + 3]]++;
    c[(bytes[i + 4] << 8) | bytes[i + 5]]++;
    d[(bytes[i + 6] << 8) | bytes[i + 7]]++;
  }

  // fold the four tables into one count per byte value
  const counts = new Uint32Array(256);
  for (let p = 0; p < PAIRS; p++) {
    const t = a[p] + b[p] + c[p] + d[p];
    if (t === 0) continue;
    counts[p >>> 8] += t;
    counts[p & 255] += t;
  }

  // a trailing byte that could not form a pair
  for (; i < n; i++) counts[bytes[i]]++;

  let present = 0;
  let size = 0;
  for (let v = 0; v < 256; v++) {
    const cnt = counts[v];
    if (cnt === 0) continue;
    present++;
    size += width(v) + 1 + width(cnt) + 1;
  }

  if (present === 0) {
    writeFileSync(`${OUT_DIR}/${id}.out`, "");
    return;
  }

  const out = Buffer.allocUnsafe(size);
  let at = 0;
  for (let v = 0; v < 256; v++) {
    const cnt = counts[v];
    if (cnt === 0) continue;
    at = putNum(out, at, v);
    out[at++] = 0x20;
    at = putNum(out, at, cnt);
    out[at++] = 0x0a;
  }
  writeFileSync(`${OUT_DIR}/${id}.out`, out);
}

/** Decimal width of a non-negative safe integer. */
function width(x: number): number {
  return x < 10 ? 1
    : x < 100 ? 2
    : x < 1000 ? 3
    : x < 10000 ? 4
    : x < 100000 ? 5
    : x < 1000000 ? 6
    : x < 10000000 ? 7
    : x < 100000000 ? 8
    : x < 1000000000 ? 9
    : 10;
}

/** Write x in decimal at `at`, returning the offset after it. */
function putNum(buf: Buffer, at: number, x: number): number {
  if (x < 10) {
    buf[at++] = 0x30 + x;
    return at;
  }
  const w = width(x);
  const start = at;
  let left = w;
  let v = x;
  at += w;
  while (left-- > 0) {
    buf[start + left] = 0x30 + (v % 10);
    v = (v / 10) | 0;
  }
  return at;
}

// The harness mounts exactly one case. When the directory is readable, take the case names
// from it; otherwise fall back to the single conventional name.
let ids: string[] = [];
try {
  ids = readdirSync(IN_DIR)
    .filter((f) => f.endsWith(".in"))
    .map((f) => f.slice(0, -3))
    .sort();
} catch {
  ids = [];
}

if (ids.length === 0) {
  runCase("input");
} else {
  for (const id of ids) runCase(id);
}
