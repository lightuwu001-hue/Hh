import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { isAllowedRequest } = createRequire(import.meta.url)('../screen-capture.cjs') as {
  isAllowedRequest: (details: { url: string; method: string }, assetOrigin?: string) => boolean;
};
const STUDIO = 'http://127.0.0.1:5177';
const allowed = (url: string, origin?: string, method = 'GET') => isAllowedRequest({ url, method }, origin);

describe('requests a captured screen may make', () => {
  it('reaches asset files of the named studio only', () => {
    expect(allowed(`${STUDIO}/api/assets/file/sword`, STUDIO)).toBe(true);
    expect(allowed(`${STUDIO}/api/assets/file/sword`)).toBe(false);
    expect(allowed(`${STUDIO}/api/assets/file/sword`, STUDIO, 'DELETE')).toBe(false);
    for (const path of ['/api/assets', '/api/workspace', '/api/assets/file/../../workspace', '/api/assets/file/%2e%2e']) {
      expect(allowed(STUDIO + path, STUDIO)).toBe(false);
    }
    expect(allowed('http://127.0.0.1:9999/api/assets/file/sword', STUDIO)).toBe(false);
    expect(allowed('http://evil.example:80/api/assets/file/sword', 'http://evil.example:80')).toBe(false);
  });

  it('keeps its other limits', () => {
    expect(allowed('https://fonts.gstatic.com/a.woff2')).toBe(true);
    expect(allowed('data:image/png;base64,AA')).toBe(true);
    expect(allowed('https://evil.example/a.png', STUDIO)).toBe(false);
    expect(allowed('file:///C:/secret.txt', STUDIO)).toBe(false);
  });
});
