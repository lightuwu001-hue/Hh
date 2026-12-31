/**
 * @gdt/cli — `gdt screen <id>`: finds or starts the one HTML file a screen mockup is edited in.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { getProjectPlannedScreens, portableScreenId, validateCustomScreen } from '@gdt/core';
import type { GdtRegistry, ProjectCompositionSpec, ValidationReport } from '@gdt/schema';
import { createStarterScreen, readScreens, saveScreen, screenPath, type ScreenProblem } from '@gdt/workspace';

export interface ScreenCommandResult {
  path: string;
  /** True when this call wrote the starter */
  created: boolean;
  /** Set when the file could not be read as a screen. There is no report then */
  unreadable?: string;
  report?: ValidationReport;
}

/** A problem's text with the file it belongs to */
export function describeScreenProblem(problem: ScreenProblem): string {
  return `${problem.file}: ${problem.message}`;
}

export function openScreenFile(
  cwd: string,
  registry: GdtRegistry,
  spec: ProjectCompositionSpec,
  id: string
): ScreenCommandResult {
  portableScreenId(id);
  const path = screenPath(cwd, id);
  const { screens, problems } = readScreens(cwd);
  const existing = screens[id];
  if (existing && existsSync(path)) {
    return { path, created: false, report: validateCustomScreen(registry, spec, existing) };
  }
  if (existsSync(path)) {
    const own = problems.filter((p) => p.severity === 'error' && p.file.endsWith(`${id}.html`));
    return {
      path,
      created: false,
      unreadable: own.map(describeScreenProblem).join('\n') || `${path}: 화면으로 읽을 수 없습니다.`,
    };
  }

  // Screens built from nodes have no page and stay JSON.
  if (existing && !existing.customHtml?.trim()) {
    return {
      path: join(cwd, 'gdt-workspace', 'screens', `${id}.json`),
      created: false,
      report: validateCustomScreen(registry, spec, existing),
    };
  }

  const plan = getProjectPlannedScreens(spec, registry).find((p) => p.id === id);
  if (!plan && !existing) {
    throw new Error(`'${id}' 화면이 계획에 없습니다. gdt scaffold --screens 로 먼저 등록하세요.`);
  }
  // A screen that only exists as legacy JSON moves into the HTML file instead of starting over.
  const screen = existing ?? createStarterScreen(plan!);
  const saved = saveScreen(cwd, screen);
  return { path: saved.path, created: true, report: validateCustomScreen(registry, spec, screen) };
}
