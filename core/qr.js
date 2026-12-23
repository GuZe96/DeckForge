// QR code of a short text, as an SVG: always version 4 (33×33), level L, mask 0. 78 bytes are more than the address of the deck needs.
const N = 33, DATA = 80, FIX = 20; // side, data bytes, error correction bytes
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

// Reed-Solomon: remainder of the data divided by (x-1)(x-2)(x-4)…
function errorBytes(data) {
  let gen = [1];
  for (let i = 0; i < FIX; i++) gen = [...gen, 0].map((v, j) => v ^ mul(gen[j - 1] || 0, EXP[i]));
  const ec = new Array(FIX).fill(0);
  for (const b of data) { const f = b ^ ec.shift(); ec.push(0); for (let j = 0; j < FIX; j++) ec[j] ^= mul(gen[j + 1], f); }
  return ec;
}

// 33 rows of 0 and 1 (1 = dark)
function qrMatrix(text) {
  const bytes = Buffer.from(text); if (bytes.length > DATA - 2) throw new Error('Text too long for the QR code');
  // 4 = "bytes" mode, then the length, the text and 4 zero bits; the rest is standard filler
  const data = [...Buffer.from('4' + bytes.length.toString(16).padStart(2, '0') + bytes.toString('hex') + '0', 'hex')];
  for (let pad = 0xec; data.length < DATA; pad ^= 0xec ^ 0x11) data.push(pad);
  const m = Array.from({ length: N }, () => new Array(N).fill(null));
  const square = (r, c, size, dark) => { for (let y = -size; y <= size; y++) for (let x = -size; x <= size; x++) if (m[r + y] && c + x >= 0 && c + x < N) m[r + y][c + x] = +dark(Math.max(Math.abs(x), Math.abs(y))); };
  for (const [r, c] of [[3, 3], [3, N - 4], [N - 4, 3]]) square(r, c, 4, (d) => d !== 2 && d !== 4);
  square(26, 26, 2, (d) => d !== 1);
  for (let i = 8; i < N - 8; i++) m[6][i] = m[i][6] = +(i % 2 === 0);
  for (let i = 0; i < 15; i++) { // level and mask, written twice
    const bit = (0b111011111000100 >> i) & 1;
    m[i < 6 ? i : i < 8 ? i + 1 : N - 15 + i][8] = bit;
    m[8][i < 8 ? N - 1 - i : i === 8 ? 7 : 14 - i] = bit;
  }
  m[N - 8][8] = 1;
  const bits = [...data, ...errorBytes(data)].flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((s) => (b >> s) & 1));
  let n = 0, up = true;
  for (let col = N - 1; col > 0; col -= 2, up = !up) { // two columns at a time, up and down, skipping the dotted one
    if (col === 6) col--;
    for (let k = 0; k < N; k++) for (const c of [col, col - 1]) { const r = up ? N - 1 - k : k; if (m[r][c] === null) m[r][c] = (bits[n++] || 0) ^ +((r + c) % 2 === 0); }
  }
  return m;
}

// with the 4 white modules of margin that readers need
const qrSvg = (text) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${N + 8} ${N + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M-4-4h${N + 8}v${N + 8}h-${N + 8}z"/><path d="${
  qrMatrix(text).flatMap((row, r) => row.map((v, c) => (v ? `M${c} ${r}h1v1h-1z` : ''))).join('')}"/></svg>`;

module.exports = { qrMatrix, qrSvg };
