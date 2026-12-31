import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { findBlockedCode } = require('../blocked-code.cjs') as {
  findBlockedCode: (sources: { html?: string; css?: string; fontImports?: unknown }) => string[];
};

describe('blocked code in a screen', () => {
  it.each([
    ['<STYLE>.a{}</STYLE>', ['screen.html의 <style> 태그는 화면에서 제거됩니다. CSS는 screen.css에 적습니다.']],
    ['<script>let a = "<iframe>";</script>', ['screen.html의 <script> 태그는 화면에서 제거됩니다. 스크립트는 screen.js에 적습니다.']],
    ['<link rel="stylesheet" href="x">', ['screen.html의 <link> 태그는 화면에서 제거됩니다. 웹폰트는 meta.json의 fontImports에 적습니다.']],
    ['<iframe src="a"></iframe><iframe src="b"></iframe>', ['screen.html의 <iframe> 태그는 화면에서 제거됩니다.']],
    ['<object></object><embed><meta charset="x"><base href="/">', ['object', 'embed', 'meta', 'base'].map((t) => `screen.html의 <${t}> 태그는 화면에서 제거됩니다.`)],
    ['<a class="x" href="javascript:void(0)">', ['screen.html의 javascript: 주소는 화면에서 제거됩니다: href="javascript:void(0)"']],
  ])('names what is taken out of the markup: %s', (html, expected) => {
    expect(findBlockedCode({ html })).toEqual(expected);
  });

  it.each([
    ['@import url("https://fonts.googleapis.com/css2?family=A:wght@400;700");', ['screen.css의 @import는 화면에서 제거됩니다. 웹폰트는 meta.json의 fontImports에 적습니다.']],
    ['.a{width:expression(1)}', ['screen.css의 expression()은 화면에서 차단됩니다.']],
    ['.a{background:url(javascript:x)}', ['screen.css의 javascript: 주소는 화면에서 제거됩니다.']],
    [
      '.a{background:url( "https://a.example/1.png" )} .b{background:url(http://a.example/2.png)}',
      ['screen.css의 외부 url()은 화면에서 불러오지 않습니다: https://a.example/1.png, http://a.example/2.png'],
    ],
  ])('names what is taken out of the CSS: %s', (css, expected) => {
    expect(findBlockedCode({ css })).toEqual(expected);
  });

  it('names only the font addresses a screen does not load', () => {
    const google = 'https://fonts.googleapis.com/css2?family=A';
    const found = findBlockedCode({ fontImports: [google, 'https://cdn.jsdelivr.net/a.css', 'https://unpkg.com/a.css'] });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/제외된 주소: https:\/\/unpkg\.com\/a\.css$/);
  });

  it('passes over comments, text, data and asset addresses, and references inside an SVG', () => {
    expect(
      findBlockedCode({
        html: `<!-- <style> goes in screen.css --><p title="<script>">javascript: &lt;script&gt; @import</p>
          <svg><metadata></metadata><use href="#id"/><use xlink:href="#id"/></svg><img src="asset://sword"><a href="#">x</a>`,
        css: `/* @import, expression( and url(https://a.example/x.png) */
          .a::before{content:"@import url(https://a.example/x.png) expression("}
          .b{background:url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>")} .c{mask:url(#m)} .d{background:url(asset://bg)}`,
      })
    ).toEqual([]);
  });

  it('does not hang on tags and imports that are never closed', () => {
    const html = `${'<script>'.repeat(7000)}${'</script '.repeat(7000)}`;
    const startedAt = performance.now();
    expect(findBlockedCode({ html, css: '@import url(a '.repeat(7000) })).toHaveLength(2);
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });
});
