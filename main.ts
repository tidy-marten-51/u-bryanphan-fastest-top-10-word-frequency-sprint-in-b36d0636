// Fastest Top-10 Word Frequency Sprint in Node.
//
// Reads the single /input/<id>.in file (lowercase a-z words separated by
// whitespace) and writes the ten most frequent words to /output/<id>.out,
// one per line as "<word> <count>", count descending, ties broken by
// ascending byte order.
//
// Kernel: one pass over the raw bytes. Each word is hashed while it is
// scanned and counted in a custom open-addressing table that stores only
// the word's offset, length, hash and count in typed arrays -- no string
// is allocated for a word occurrence, however often it repeats. Hash
// collisions are resolved by comparing the actual bytes, so words that
// share a 32-bit hash are still counted separately, and counts are full
// 32-bit integers. Only the final top ten words are decoded to strings.
const fs = require('fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// Hash table sized from the input length, grown if distinct words demand.
let cap = 1 << 16;
while (cap < n / 16 && cap < 1 << 18) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap); // word offset + 1; 0 means empty slot
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let distinct = 0;

function grow() {
  const oldStarts = starts, oldLens = lens, oldCounts = counts, oldHashes = hashes;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  hashes = new Uint32Array(cap);
  for (let i = 0; i < oldStarts.length; i++) {
    const s = oldStarts[i];
    if (s === 0) continue;
    const h = oldHashes[i];
    let slot = (h ^ (h >>> 16)) & mask;
    while (starts[slot] !== 0) slot = (slot + 1) & mask;
    starts[slot] = s;
    lens[slot] = oldLens[i];
    counts[slot] = oldCounts[i];
    hashes[slot] = h;
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c >= 97 && c <= 122) {
    const s = i;
    // FNV-1a: its avalanche keeps structured vocabularies (shared
    // prefixes, generated words) from clustering in the table.
    let h = 2166136261;
    do {
      h = Math.imul(h ^ c, 16777619);
      c = buf[++i];
    } while (c >= 97 && c <= 122);
    const len = i - s;
    const hu = h >>> 0;
    let slot = (hu ^ (hu >>> 16)) & mask;
    for (;;) {
      const st = starts[slot];
      if (st === 0) {
        starts[slot] = s + 1;
        lens[slot] = len;
        counts[slot] = 1;
        hashes[slot] = hu;
        if (++distinct * 2 > cap) grow();
        break;
      }
      if (hashes[slot] === hu && lens[slot] === len) {
        const o = st - 1;
        let k = 0;
        while (k < len && buf[o + k] === buf[s + k]) k++;
        if (k === len) {
          counts[slot]++;
          break;
        }
      }
      slot = (slot + 1) & mask;
    }
  } else {
    i++;
  }
}

// Byte-order comparison of the words in two slots: negative if a < b.
function cmpSlot(a, b) {
  const oa = starts[a] - 1, ob = starts[b] - 1;
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[oa + k] - buf[ob + k];
    if (d !== 0) return d;
  }
  return la - lb;
}

// Keep the best ten slots, best first: count descending, word ascending.
const top = [];
for (let slot = 0; slot < cap; slot++) {
  const cnt = counts[slot];
  if (cnt === 0) continue;
  if (top.length === 10) {
    const worst = top[9];
    if (cnt < counts[worst]) continue;
    if (cnt === counts[worst] && cmpSlot(slot, worst) >= 0) continue;
  }
  let pos = top.length < 10 ? top.length : 9;
  while (pos > 0) {
    const prev = top[pos - 1];
    if (counts[prev] > cnt) break;
    if (counts[prev] === cnt && cmpSlot(prev, slot) < 0) break;
    pos--;
  }
  top.splice(pos, 0, slot);
  if (top.length > 10) top.length = 10;
}

let out = '';
for (const slot of top) {
  const o = starts[slot] - 1;
  out += buf.toString('latin1', o, o + lens[slot]) + ' ' + counts[slot] + '\n';
}
fs.writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), out);
