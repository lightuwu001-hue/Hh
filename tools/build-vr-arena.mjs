/* Build the original ASTRAL BLADE game as one offline HTML file. */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({
  entryPoints: [join(root, 'vr', 'src', 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
});
let js = result.outputFiles[0].text;
// A literal closing script tag in a string would terminate the inline bundle.
js = js.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(root, 'vr', 'src', 'style.css'), 'utf8');
const shell = readFileSync(join(root, 'vr', 'src', 'shell.html'), 'utf8');
const html = shell.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'vr-arena.bundle.js'), js);
writeFileSync(join(root, 'vr-arena.html'), html);
console.log(`vr-arena.html: ${Buffer.byteLength(html)} bytes · bundled JS ${Buffer.byteLength(js)} bytes · Three.js + procedural world`);
