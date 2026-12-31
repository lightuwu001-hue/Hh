import { composeDesignSystem, findRawValues, type RawValue } from '@gdt/core';
import { buildDesignSystemCssVarsMap } from '@gdt/renderer-web';
import type { GdtRegistry, ProjectCompositionSpec, ScreenSpec, ValidationReport } from '@gdt/schema';

const EXAMPLES = 5;

/** Values a screen writes itself. The generated token and shared parts block is not in a ScreenSpec, so it does not count. */
export function findScreenRawValues(screen: ScreenSpec, knownVariables: Iterable<string>): RawValue[] {
  return findRawValues({ html: screen.customHtml, css: screen.customCss, js: screen.customJs }, { knownVariables });
}

/** Adds one warning per stored screen that has values outside the tokens, whether or not the screen is selected. */
export function withRawValueWarnings(
  report: ValidationReport,
  registry: GdtRegistry,
  spec: ProjectCompositionSpec
): ValidationReport {
  let tokenVariables: string[];
  try {
    tokenVariables = Object.keys(buildDesignSystemCssVarsMap(composeDesignSystem(registry, spec)));
  } catch {
    return report; // validateProject already reports a project that cannot be composed
  }
  const knownVariables = [
    ...tokenVariables,
    // The shared parts are in every screen, so what they define is there as well
    ...(spec.authoredDesign?.parts.css.match(/--gdt-[\w-]+(?=\s*:)/g) ?? []),
  ];
  const issues = Object.entries(registry.screens).flatMap(([id, screen]) => {
    const found = findScreenRawValues(screen, knownVariables);
    if (found.length === 0) return [];
    const examples = found.slice(0, EXAMPLES).map((v) => `${v.source} ${v.text}`).join(' | ');
    return [
      {
        rule: 'zero-hardcoded-literal' as const,
        severity: 'warning' as const,
        path: `screens.${id}`,
        message: `'${id}' 화면에 토큰을 쓰지 않은 값이 ${found.length}곳 있습니다.`,
        agentFixHint:
          `맞는 토큰이 있으면 var(--gdt-...)로 쓰고, 없으면 의미 있는 이름의 토큰을 추가하세요. ` +
          `배경 그림과 연출은 HTML의 data-gdt-art나 CSS·JS의 /* gdt-art */ … /* /gdt-art */로 표시하면 세지 않습니다. ` +
          `${found.length > EXAMPLES ? `처음 ${EXAMPLES}곳` : '위치'}: ${examples}`,
      },
    ];
  });
  if (issues.length === 0) return report;
  return { ...report, warningCount: report.warningCount + issues.length, issues: [...report.issues, ...issues] };
}
