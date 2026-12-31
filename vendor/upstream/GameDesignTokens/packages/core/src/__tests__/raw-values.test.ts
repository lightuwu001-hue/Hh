import { describe, expect, it } from 'vitest';
import { findRawValues, type RawValueSources } from '../index.js';

const brief = (sources: RawValueSources, knownVariables?: string[]) =>
  findRawValues(sources, { knownVariables }).map((v) => `${v.line} ${v.kind} ${v.text}`);
const css = (body: string) => brief({ css: `.a { ${body} }` });
const js = (code: string) => brief({ js: code });

describe('findRawValues in CSS', () => {
  it.each([
    'color: #fff',
    'color: RED',
    'background: linear-gradient(rgb(0 0 0 / .3), var(--gdt-color-x))',
    'border: 1px solid oklch(0.7 0.1 200)',
    'box-shadow: 0 0 2px color(display-p3 1 0 0)',
    '--edge: #12345678',
    'color: hsl(var(--h) 50% 50%)',
    'color: color-mix(in srgb, #123456, black)',
    'color: oklch(from #123456 l c h)',
  ])('finds the colour in "%s"', (body) => expect(css(body)).toEqual([`1 color ${body}`]));

  it.each([
    'color: var(--x, #fff)',
    'color: var(--x, var(--y, rgb(1 2 3)))',
    'color: oklch(from var(--x) 0.5 c h)',
    'color: color-mix(in srgb, var(--x) 40%, black)',
    'color: color-mix(in srgb, var(--x) 40%, #000)',
    'color: rgb(var(--rgb) / .5)',
    'color: rgba(var(--rgb), .5)',
    'background: linear-gradient(transparent, currentColor)',
    'background: rgba(0, 0, 0, 0)',
    'fill: url(#abc)',
    "background: url(\"data:image/svg+xml,%3Csvg fill='red' stroke='%23fff' dur='2s'\") red-ish",
    'background: url(asset://123456)',
    '-webkit-mask-image: linear-gradient(#000, transparent)',
    'mask: linear-gradient(black, transparent)',
    'content: "#fff red 200ms"',
    'grid-area: gold',
    'animation-name: tan',
    'filter: tan(1)',
    '/* color: #fff */ color: inherit',
  ])('leaves "%s"', (body) => expect(css(body)).toEqual([]));

  it('leaves selectors, prelude conditions and definition blocks', () => {
    expect(
      brief({
        css: `#fade, #add:hover { top: 0 } @media (min-width: 200px) { a:hover { top: 0; & #bed { left: 0 } } }
@font-face { font-family: "Own"; src: url(x) } @property --p { syntax: "<color>"; inherits: true; initial-value: #fff }`,
      })
    ).toEqual([]);
  });

  it('leaves a variable that only a mask reads', () => {
    const fade = '--fade: linear-gradient(#000, transparent); mask-image: var(--fade)';
    expect(css(fade)).toEqual([]);
    expect(css(`${fade}; background: var(--fade)`)).toHaveLength(1);
  });

  it('finds times in animations, transitions and custom properties', () => {
    expect(css('transition: opacity .2s')).toEqual(['1 time transition: opacity .2s']);
    expect(css('animation-delay: calc(var(--i) * 40ms)')).toHaveLength(1);
    expect(css('--wait: 120ms')).toHaveLength(1);
    expect(css('animation: spin-2s var(--d, 2s) steps(4) 0s')).toEqual([]);
    expect(css('animation-duration: 0.01ms !important')).toEqual([]);
  });

  it('finds font names, not generic families or the fallback of a token', () => {
    expect(css('font-family: "Noto Sans KR", sans-serif')).toHaveLength(1);
    expect(css('font: italic 700 48px/1.1 Arial Black, serif')).toHaveLength(1);
    expect(css("font: 700 12px 'Own'")).toHaveLength(1);
    expect(css("font-family: var(--gdt-font-ui), 'Noto Sans KR'")).toEqual([]);
    expect(css('font: 400 var(--s)/1.05 var(--gdt-font-display), Arial')).toEqual([]);
    expect(css('font: 700 1em/1.5 system-ui, sans-serif')).toEqual([]);
    expect(css('font: inherit; font-family: inherit !important')).toEqual([]);
  });

  it('leaves what is between scene art comments, and needs the end comment', () => {
    const art = '.a { color: #111 }\n/* gdt-art */\n.b { color: #222; transition: all 2s }\n/* /gdt-art */\n.c { color: #333 }';
    expect(brief({ css: art })).toEqual(['1 color color: #111', '5 color color: #333']);
    expect(brief({ css: '/* gdt-art */ .b { color: #222 }' })).toHaveLength(1);
  });

  it('reports a declaration once, and its raw values when it is long', () => {
    expect(css('background: linear-gradient(#111, #222)')).toHaveLength(1);
    const [found] = findRawValues({ css: `.a { background: ${'var(--gdt-color-long-name), '.repeat(10)}#123456, #654321 }` });
    expect(found).toMatchObject({ property: 'background', text: 'background: … #123456 … #654321 …' });
  });
});

describe('findRawValues in HTML', () => {
  it('reads style, presentation attributes, style and script blocks with their lines', () => {
    const html = `<div style="color:#111;
 transition: all 1s; font-family:&quot;Own&quot;">#222 rgb(1,2,3) red</div>
<path fill="red" stroke='#333' id="abc" href="#fff"/>
<style>
.a { color: #444 }</style>
<script>
const c = '#555555';</script>
<script type="application/json">{"c":"#666"}</script>
<!-- <i style="color:#777"> -->`;
    expect(brief({ html })).toEqual([
      '1 color color: #111',
      '2 time transition: all 1s',
      '2 font font-family: " Own"',
      '3 color fill: red',
      '3 color stroke: #333',
      '5 color color: #444',
      '7 color #555555',
    ]);
  });

  it('leaves scene art, masks and gradients by id', () => {
    expect(
      brief({
        html: `<div data-gdt-backdrop><div style="color:#111"><div></div></div><style>.a{color:#222}</style></div>
<svg data-gdt-art><path fill="#333"/></svg><mask id="m"><rect fill="#fff"/></mask><path fill="url(#abc)" stroke="none"/><i style="color:#444"></i>`,
      })
    ).toEqual(['2 color color: #444']);
  });
});

describe('findRawValues in JS', () => {
  it('finds colours in strings, templates and markup', () => {
    expect(js("const a = '#1b1f1d';")).toHaveLength(1);
    expect(js('ctx.strokeStyle = `rgba(1, 2, 3, ${a})`;')).toHaveLength(1);
    expect(js("el.style.background = 'gold';")).toHaveLength(1);
    expect(js("el.style.transition = 'opacity 200ms';")).toEqual(['1 time transition: opacity 200ms']);
    expect(js("el.style.setProperty('--c', '#abc');")).toEqual(['1 color --c: #abc']);
    expect(js("el.style.cssText = 'top:0;color:#abc';")).toHaveLength(1);
    expect(js('x = `<b>${on ? `<i style="color:#abc">` : ""}</b>`;')).toEqual(['1 color color: #abc']);
    expect(js('x = "<i style=\\"color:#abc\\">";')).toHaveLength(1);
    expect(js("x = '\" fill=\"#abc\">';")).toHaveLength(1);
  });

  it('leaves selectors, addresses, text, comments, timers and computed values', () => {
    expect(
      js(`// '#fff'
/* '#fff' */
document.querySelector('#fade'); $('#add'); byId('#bed'); a.closest("#c0ffee");
link.href = '#fab'; if (location.hash === '#add') go();
say('주문 #123'); say('red alert'); const rank = 'gold';
setTimeout(go, 200); const time = '200ms';
const re = /['"#fff]/; const half = a / b; const c = '#' + hex; const d = \`#\${hex}\`;
el.style.color = \`rgb(\${r}, \${g}, \${b})\`; el.style.transitionDelay = \`\${n * 40}ms\`;
el.style.color = 'var(--x, #fff)';`)
    ).toEqual([]);
  });
});

describe('unknown tokens', () => {
  it('is checked only with the known variables, against tokens and local definitions', () => {
    const css = '.a { --gdt-local: 1; color: var(--gdt-color-a); top: var(--gdt-local); left: var(--gdt-nope, 1px) }';
    expect(brief({ css })).toEqual([]);
    expect(brief({ css }, ['--gdt-color-a'])).toEqual(['1 unknown-token left: var(--gdt-nope, 1px)']);
    expect(brief({ js: "a('var(--gdt-nope)'); b(`var(--gdt-${x})`); c('var(--gdt-' + x)" }, [])).toEqual([
      '1 unknown-token var(--gdt-nope)',
    ]);
  });
});

describe('cost', () => {
  it.each([
    ['css', '.a{color:#fff;transition:all 1s}\n'],
    ['css', '/* gdt-art */ '],
    ['css', 'url('],
    ['css', '"\n'],
    ['css', '('],
    ['html', '<i style="color:#fff">'],
    ['html', '<'],
    ['html', '<!--'],
    ['html', '<style>'],
    ['html', '<a b="'],
    ['js', "a='#fff';`${b}`;"],
    ['js', '`${'],
    ['js', '= /a['],
    ['js', ' '],
  ] as const)('reads 300,000 characters of %s "%s" quickly', (source, unit) => {
    const text = unit.repeat(Math.ceil(300_000 / unit.length));
    const start = performance.now();
    findRawValues({ [source]: text });
    // About 0.1s when it is linear; far more than a busy machine needs, far less than quadratic time
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
