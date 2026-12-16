import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const start = performance.now();
const outDir = path.resolve('dist-extension');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: ['extension/content.ts', 'extension/popup.ts'],
  outdir: outDir,
  bundle: true,
  minify: true,
  target: ['chrome114'],
  format: 'iife',
  legalComments: 'none',
});

for (const staticFile of ['manifest.json', 'styles.css', 'popup.html']) {
  fs.copyFileSync(
    path.resolve('extension', staticFile),
    path.resolve(outDir, staticFile)
  );
}

const iconsSrc = path.resolve('extension', 'icons');
if (fs.existsSync(iconsSrc)) {
  fs.cpSync(iconsSrc, path.resolve(outDir, 'icons'), { recursive: true });
}

const elapsedMs = (performance.now() - start).toFixed(1);
console.log(`Built Chrome MV3 extension in ${elapsedMs}ms -> dist-extension/`);

