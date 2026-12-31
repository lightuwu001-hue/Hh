import type { CompoundComponentDef } from '@gdt/schema';

export const COMPOUND_COMPONENTS: Record<string, CompoundComponentDef> = {
  ResourceHeaderBar: {
    id: 'ResourceHeaderBar',
    name: 'Currency & Resource Cluster',
    description: 'Compact top-end HUD cluster displaying rolling currency and essence counters.',
    exposedProps: ['goldBindKey', 'shardBindKey'],
    root: {
      id: 'res-bar',
      kind: 'Frame',
      layout: {
        anchor: 'topEnd',
        direction: 'horizontal',
        gapToken: '{spacing.md}',
        paddingToken: '{spacing.sm}',
      },
      styleTokens: {
        surface: '{surface.hud}',
        shape: '{shape.badge}',
        frame: '{frame.card}',
        borderColor: '{color.border.subtle}',
      },
      children: [
        {
          id: 'gold-roller',
          kind: 'CurrencyRoller',
          bindDataKey: 'resources.gold',
          props: { iconId: 'coin', prefix: 'GOLD' },
          styleTokens: {
            textColor: '{color.accent.primary}',
            fontSize: '{typography.size.md}',
            fontFamily: '{typography.family.display}',
          },
        },
        {
          id: 'essence-roller',
          kind: 'CurrencyRoller',
          bindDataKey: 'resources.essence',
          props: { iconId: 'gem', prefix: 'AETHER' },
          styleTokens: {
            textColor: '{color.accent.secondary}',
            fontSize: '{typography.size.md}',
            fontFamily: '{typography.family.display}',
          },
        },
      ],
    },
  },

  ObjectiveTracker: {
    id: 'ObjectiveTracker',
    name: 'Quest / Tactical Objective Plate',
    description: 'Translucent HUD tracker with dual-encoded status badge and wrap-safe objective text.',
    exposedProps: ['bindDataKey'],
    root: {
      id: 'obj-plate',
      kind: 'Frame',
      layout: {
        anchor: 'topEnd',
        direction: 'vertical',
        gapToken: '{spacing.2xs}',
        paddingToken: '{spacing.sm}',
      },
      styleTokens: {
        surface: '{surface.hud}',
        shape: '{shape.card}',
        frame: '{frame.card}',
        borderColor: '{color.border.subtle}',
      },
      children: [
        {
          id: 'obj-badge',
          kind: 'Badge',
          bindDataKey: 'objective.category',
          overflowPolicy: 'ellipsis',
          props: { iconId: 'compass' },
          styleTokens: {
            semantic: '{semantic.intent.info}',
            fontSize: '{typography.size.xs}',
          },
        },
        {
          id: 'obj-title',
          kind: 'Text',
          bindDataKey: 'objective.title',
          overflowPolicy: 'wrap',
          styleTokens: {
            color: '{color.text.primary}',
            fontSize: '{typography.size.md}',
            fontWeight: '{typography.weight.bold}',
          },
        },
        {
          id: 'obj-progress',
          kind: 'Text',
          bindDataKey: 'objective.progressText',
          overflowPolicy: 'ellipsis',
          styleTokens: {
            color: '{color.text.secondary}',
            fontSize: '{typography.size.sm}',
          },
        },
      ],
    },
  },

  ForgeStatComparePlate: {
    id: 'ForgeStatComparePlate',
    name: 'Temper Stat Delta Preview Plate',
    description: 'Reusable crafting/upgrade stat delta preview comparing current vs tempered attributes with dual-encoded buff badges.',
    exposedProps: ['bindDataKey'],
    root: {
      id: 'forge-stat-plate',
      kind: 'Frame',
      layout: {
        direction: 'vertical',
        gapToken: '{spacing.xs}',
        paddingToken: '{spacing.md}',
      },
      styleTokens: {
        surface: '{surface.inset}',
        shape: '{shape.card}',
        frame: '{frame.card}',
        borderColor: '{color.border.subtle}',
      },
      children: [
        {
          id: 'stat-delta-header',
          kind: 'Badge',
          bindDataKey: 'forgeDelta.tierLabel',
          overflowPolicy: 'ellipsis',
          props: { iconId: 'arrow-up-double' },
          styleTokens: {
            semantic: '{semantic.intent.positive}',
            fontSize: '{typography.size.xs}',
          },
        },
        {
          id: 'stat-delta-primary',
          kind: 'Text',
          bindDataKey: 'forgeDelta.primaryStat',
          overflowPolicy: 'autoShrink',
          styleTokens: {
            color: '{color.text.primary}',
            fontFamily: '{typography.family.display}',
            fontSize: '{typography.size.lg}',
            fontWeight: '{typography.weight.bold}',
          },
        },
        {
          id: 'stat-delta-sub',
          kind: 'Text',
          bindDataKey: 'forgeDelta.secondaryStat',
          overflowPolicy: 'wrap',
          styleTokens: {
            color: '{color.accent.primary}',
            fontSize: '{typography.size.sm}',
            fontWeight: '{typography.weight.bold}',
          },
        },
      ],
    },
  },
};
