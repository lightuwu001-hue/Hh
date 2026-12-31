import type { ResolvedDesignSystem } from '@gdt/core';
import { buildCustomScreenSrcdoc } from '@gdt/renderer-web';
import type { PlannedScreenSpec } from '@gdt/schema';

/**
 * The Studio's own screen document with empty slots, so the AI bridge can render a draft
 * exactly as the Studio will. Slot texts are read by studio/electron/screen-workspace.cjs.
 */
export function buildScreenPreviewShell(ds: ResolvedDesignSystem, plan: PlannedScreenSpec): string {
  const root = { id: `${plan.id}-root`, kind: 'SafeZone' as const, children: [] };
  return buildCustomScreenSrcdoc({
    ds,
    frame: null,
    screen: {
      activeActId: 'default',
      fixtureVariant: 'standard',
      boundData: {},
      root,
      spec: {
        id: plan.id,
        name: plan.name,
        category: plan.category,
        description: '',
        defaultBackdrop: 'dark-dungeon',
        layer: plan.layer,
        root,
        acts: [],
        fixtures: { standard: {}, empty: {}, maxOverflow: {}, longText: {}, cjk: {} },
        customHtml: 'GDT_SLOT_HTML',
        customCss: '/*GDT_SLOT_CSS*/',
        customJs: '/*GDT_SLOT_JS*/',
      },
    },
  });
}
