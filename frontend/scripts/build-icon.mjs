// Render the existing vector logo into a Windows icon; no external image service.
import { chromium } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';

const svg = await readFile(new URL('../public/hedron.svg', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0;background:transparent}body{width:256px;height:256px;display:flex;align-items:center;justify-content:center}svg{width:190px;height:240px}</style>${svg}`);
  const png = await page.screenshot({ omitBackground: true });
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // ICO, one 256 x 256 PNG image.
  header.writeUInt16LE(1, 4);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  const output = new URL('../../assets/', import.meta.url);
  await mkdir(output, { recursive: true });
  await writeFile(new URL('hedron.ico', output), Buffer.concat([header, png]));
} finally {
  await browser.close();
}
