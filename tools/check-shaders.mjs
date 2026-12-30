// Parse every GLSL program with @shaderfrog/glsl-parser and cross-check uniforms.
import { readFileSync } from 'fs';
import { parser } from '@shaderfrog/glsl-parser';
const src = readFileSync('src/js/28_shaders.js', 'utf8');
const programs = new Function(src + '\nreturn SHADERS;')();
let errs = 0, warns = 0;
for (const [name, p] of Object.entries(programs)) {
  for (const stage of ['vert','frag']) {
    try { parser.parse(p[stage]); }
    catch (e) { errs++; console.log(`PARSE ERROR ${name}.${stage}: ${e.message.split('\n')[0]}`); }
  }
  const declared = new Set();
  for (const stage of ['vert','frag']) {
    const re = /uniform\s+\w+\s+(\w+)\s*;/g; let m;
    while ((m = re.exec(p[stage]))) declared.add(m[1]);
  }
  for (const u of p.uniforms) if (!declared.has(u)) { warns++; console.log(`WARN ${name}: declared spec '${u}' not in GLSL`); }
  for (const u of declared) if (!p.uniforms.includes(u)) { warns++; console.log(`WARN ${name}: GLSL uniform '${u}' missing from spec (incl. common header counts)`); }
}
console.log(`shaders: ${Object.keys(programs).length} programs, ${errs} errors, ${warns} warnings`);
process.exit(errs ? 1 : 0);
