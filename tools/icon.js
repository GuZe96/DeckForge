// Draws assets/icon.ico from the two SVG files: npx electron tools/icon.js
// 48 pixels and up come from icon.svg; below that the details would blur, so icon-small.svg is used.
// Only the 256 one is stored as PNG: some Windows programs cannot read the small sizes in that format.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');
  const draw = async (size) => {
    const svg = fs.readFileSync(path.join(dir, size < 48 ? 'icon-small.svg' : 'icon.svg')).toString('base64');
    const [png, rgba] = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image(${size}, ${size}); img.src = 'data:image/svg+xml;base64,${svg}'; await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = ${size}; c.getContext('2d').drawImage(img, 0, 0, ${size}, ${size});
      const px = c.getContext('2d').getImageData(0, 0, ${size}, ${size}).data;
      return [c.toDataURL('image/png').split(',')[1], btoa(Array.from(px, (b) => String.fromCharCode(b)).join(''))];
    })()`);
    return { png: Buffer.from(png, 'base64'), rgba: Buffer.from(rgba, 'base64') };
  };
  // bitmap of an ICO: header, BGRA rows from the bottom, then the 1-bit mask (empty: transparency is in the alpha)
  const bmp = (size, rgba) => {
    const h = Buffer.alloc(40), px = Buffer.alloc(size * size * 4), mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
    h.writeUInt32LE(40, 0); h.writeInt32LE(size, 4); h.writeInt32LE(size * 2, 8); h.writeUInt16LE(1, 12); h.writeUInt16LE(32, 14); h.writeUInt32LE(px.length + mask.length, 20);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = (y * size + x) * 4, b = ((size - 1 - y) * size + x) * 4; px[b] = rgba[a + 2]; px[b + 1] = rgba[a + 1]; px[b + 2] = rgba[a]; px[b + 3] = rgba[a + 3]; }
    return Buffer.concat([h, px, mask]);
  };
  const drawn = []; for (const s of SIZES) drawn.push(await draw(s));
  const images = drawn.map(({ png, rgba }, i) => (SIZES[i] === 256 ? png : bmp(SIZES[i], rgba)));
  // ICO: 6 bytes of header, 16 for each image, then the images
  const head = Buffer.alloc(6 + 16 * SIZES.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4);
  let at = head.length;
  SIZES.forEach((s, i) => {
    const o = 6 + 16 * i; head[o] = head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(images[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += images[i].length;
  });
  fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([head, ...images]));
  if (process.argv[2]) SIZES.forEach((s, i) => fs.writeFileSync(path.join(process.argv[2], `${s}.png`), drawn[i].png));
  console.log('icon.ico:', SIZES.join(', '));
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
