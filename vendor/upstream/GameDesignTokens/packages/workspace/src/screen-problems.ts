import type { ValidationReport } from '@gdt/schema';
import type { ScreenProblem } from './screen-document.js';

/** Adds screen files that could not be read. The registry leaves them out, so the validator cannot see them. */
export function withScreenProblems(report: ValidationReport, problems: readonly ScreenProblem[]): ValidationReport {
  if (problems.length === 0) return report;
  const errors = problems.filter((p) => p.severity === 'error').length;
  return {
    ...report,
    valid: report.valid && errors === 0,
    errorCount: report.errorCount + errors,
    warningCount: report.warningCount + problems.length - errors,
    issues: [
      ...report.issues,
      ...problems.map((p) => ({
        rule: 'schema-integrity' as const,
        severity: p.severity,
        path: p.file,
        message: p.message,
        agentFixHint: '화면 HTML 파일을 직접 고치세요. 이전 내용은 gdt-workspace/screen-history/에 있을 수 있습니다.',
      })),
    ],
  };
}
