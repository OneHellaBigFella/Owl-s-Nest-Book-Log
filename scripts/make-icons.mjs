// One-off: renders the app icon PNGs from an inline SVG with Playwright.
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
import fs from "node:fs";

const svg = (pad, radius) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${radius}" fill="#17130f"/>
<g transform="translate(${pad} ${pad}) scale(${(512 - pad * 2) / 512})">
<rect x="118" y="96" width="56" height="320" rx="10" fill="#e0925f"/>
<rect x="190" y="124" width="52" height="292" rx="10" fill="#efe6d8"/>
<rect x="258" y="84" width="60" height="332" rx="10" fill="#c46a3e"/>
<rect x="334" y="140" width="56" height="276" rx="10" fill="#a39682" transform="rotate(8 362 416)"/>
<rect x="96" y="404" width="320" height="16" rx="8" fill="#e0925f"/></g></svg>`;

const b = await chromium.launch();
const p = await b.newPage();
fs.mkdirSync("public/icons", { recursive: true });
for (const [name, size, pad, radius] of [
  ["icon-192", 192, 0, 112], ["icon-512", 512, 0, 112], ["icon-maskable-512", 512, 70, 0], ["apple-touch-icon", 180, 0, 0],
]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<body style="margin:0;background:#17130f">${svg(pad, radius).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body>`);
  await p.screenshot({ path: `public/icons/${name}.png`, omitBackground: true });
}
await b.close();
