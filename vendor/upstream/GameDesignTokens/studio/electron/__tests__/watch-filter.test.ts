import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { isCustomReloadChange, isCustomScreenChange, isRootReloadChange } = require('../watch-filter.cjs') as Record<
  'isCustomReloadChange' | 'isCustomScreenChange' | 'isRootReloadChange',
  (filename: string | null) => boolean
>;

describe('workspace watch filter', () => {
  it('publishes only the saved screen, never a working copy or an export snapshot', () => {
    for (const name of ['source/shop/screen.css', 'portable-id.json', 'portable-history/shop.json', 'screen-history/shop.json', 'screen-conflicts/shop.html', '.work', '.work\\gdt-screen-a\\target\\screen.html', '.studio-server.json', '.studio-server.log']) {
      expect(isCustomReloadChange(name)).toBe(false);
      expect(isRootReloadChange('gdt-workspace/' + name)).toBe(false);
    }
    expect(isRootReloadChange('gdt-workspace/screens/shop.json')).toBe(true);
  });

  it('ignores asset library and memo picture writes', () => {
    for (const name of ['assets', 'assets\\로고.png', 'assets/a.png', 'assets.json', 'assets.json.12-1.tmp']) {
      expect(isCustomReloadChange(name), name).toBe(false);
    }
    for (const name of ['gdt-workspace', 'ui-feedback-pictures', 'ui-feedback-pictures\\a-before.png', null]) {
      expect(isRootReloadChange(name), String(name)).toBe(false);
    }
  });

  it('knows the legacy screen folder from its look-alikes', () => {
    for (const name of ['screens', 'screens\\shop.json', 'screens/shop.json']) expect(isCustomScreenChange(name), name).toBe(true);
    for (const name of ['screens-old/a.json', 'screen-history/shop.json', null]) {
      expect(isCustomScreenChange(name), String(name)).toBe(false);
    }
  });

  it('still reports project changes', () => {
    for (const name of ['screens\\shop.json', 'draft-session.json', 'assets-old/a.json', null]) {
      expect(isCustomReloadChange(name), String(name)).toBe(true);
    }
    expect(isRootReloadChange('gdt.project.json')).toBe(true);
    expect(isRootReloadChange('ui-feedback.json')).toBe(true);
  });
});
