import {build} from 'esbuild';
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const alias=Object.fromEntries(['core','director','renderer-web','schema','handoff','workspace'].map(name=>
  ['@gdt/'+name,join(root,'packages',name,'src/index.ts')]));
const options={absWorkingDir:root,alias,bundle:true,charset:'utf8',minify:true,target:'es2022'};
const cli=join(root,'packages/cli/dist/gdt.mjs');
const mcp=join(root,'packages/mcp/dist/portable.mjs');
const studioHost=join(root,'packages/cli/dist/studio-host.cjs');
for (const [name,outfile] of [
  ['cli',cli],['mcp',mcp],['mcp',join(root,'packages/mcp/dist/portable.cjs')],
  ['host',join(root,'packages/cli/dist/mockups.cjs')],
  ['studio-host',studioHost]
]) {
  const cjs=outfile.endsWith('.cjs');
  await build({...options,entryPoints:['scripts/portable/'+name+'.mjs'],platform:'node',format:cjs?'cjs':'esm',
    // The MCP server inside the desktop program has no studio of its own to start, and does not offer that tool
    logOverride:{'empty-import-meta':'silent'},
    banner:cjs?{}:{js:"import {createRequire as makeRequire} from 'node:module';const require=makeRequire(import.meta.url);"},outfile});
}
if(process.argv.includes('--skill')) {
  const dir=resolve(root,'exports/game-design-tokens');
  const source=join(root,'skills/game-design-tokens');
  const web=join(root,'studio/dist');
  if(!existsSync(join(web,'index.html'))) throw Error('스튜디오 화면(studio/dist)이 없습니다. npm run build:web을 먼저 실행하세요.');
  mkdirSync(join(dir,'scripts'),{recursive:true});
  cpSync(cli,join(dir,'scripts/gdt.mjs'));
  cpSync(studioHost,join(dir,'scripts/studio-host.cjs'));
  // Built page files have a hash in their name, so an older build would pile up
  rmSync(join(dir,'scripts/studio-web'),{recursive:true,force:true});
  cpSync(web,join(dir,'scripts/studio-web'),{recursive:true});
  cpSync(mcp,join(dir,'scripts/portable.mjs'));
  cpSync(join(root,'LICENSE'),join(dir,'LICENSE'));
  cpSync(join(source,'references'),join(dir,'references'),{recursive:true});
  const docs=['SKILL.md',...readdirSync(join(source,'references')).filter(f=>f.endsWith('.md')).map(f=>'references/'+f)];
  for (const name of docs) {
    const text=readFileSync(join(source,name),'utf8')
      .replaceAll('packages/cli/dist/gdt.mjs','scripts/gdt.mjs')
      .replaceAll('packages/cli/dist/bin.js','scripts/gdt.mjs')
      .replaceAll('packages/mcp/dist/portable.mjs','scripts/portable.mjs');
    const broken=text.match(/packages\/[^\s`"')]*\.m?js\b/);
    if (broken) throw Error('배포 스킬에 없는 경로입니다. '+name+': '+broken[0]);
    writeFileSync(join(dir,name),text);
  }
  console.log('Skill → '+dir);
}
