import type { ResolvedDesignSystem } from '@gdt/core';
import {
  exportTargetTokens,
  generateCompactAgentContext,
  type ExportTargetId,
} from '@gdt/handoff';
import type { FeedbackDocument, GdtRegistry } from '@gdt/schema';
import { icon } from '../icons.js';
import { escapeHtml } from '../shared/html.js';

export type StudioExportTab = ExportTargetId | 'project-json' | 'ai-prompt';

export function renderExportModalDialogHtml(opts: {
  registry: GdtRegistry;
  ds: ResolvedDesignSystem;
  feedback: FeedbackDocument;
  activeTab: StudioExportTab;
}): string {
  const { registry, ds, feedback, activeTab } = opts;

  const tabs: Array<{ id: StudioExportTab; label: string }> = [
    { id: 'ai-prompt', label: 'AI 에이전트 브리핑 (.md)' },
    { id: 'project-json', label: '프로젝트 토큰 명세 (.json)' },
    { id: 'unreal-cpp', label: 'C++ 값 참고 (.h)' },
    { id: 'unity-uss', label: 'USS 값 참고 (.uss)' },
    { id: 'godot-tres', label: 'GDScript 값 참고 (.gd)' },
    { id: 'web-css', label: 'CSS 변수 (.css)' },
  ];

  let fileName = 'gdt-handoff.md';
  let codeContent = '';

  if (activeTab === 'ai-prompt') {
    fileName = `${ds.spec.projectName}-agent-briefing.md`;
    codeContent = generateCompactAgentContext(registry, ds.spec, feedback);
  } else if (activeTab === 'project-json') {
    fileName = 'gdt.project.json';
    codeContent = JSON.stringify(
      {
        project: ds.spec,
        openFeedback: feedback.items.filter((i) => i.status !== 'resolved'),
      },
      null,
      2
    );
  } else {
    const exported = exportTargetTokens(registry, ds.spec, activeTab);
    fileName = exported[0]?.relativePath.split('/').pop() ?? `tokens.${activeTab}.txt`;
    codeContent = exported.map((f) => `// File: ${f.relativePath}\n${f.content}`).join('\n\n');
  }

  return `
    <div class="gdt-modal-backdrop" data-close-export="1">
      <div class="gdt-export-dialog">
        <header class="gdt-export-head">
          <h2>내보내기</h2>
          <button type="button" class="gdt-icon-btn" data-close-export="1">${icon('close', 16)}</button>
        </header>

        <div class="gdt-export-tabs">
          ${tabs
            .map(
              (t) => `
            <button
              type="button"
              class="gdt-export-tab ${activeTab === t.id ? 'active' : ''}"
              data-export-tab="${t.id}"
            >${t.label}</button>
          `
            )
            .join('')}
        </div>

        <div class="gdt-export-code-wrap">
          <pre id="gdt-export-code-pre">${escapeHtml(codeContent)}</pre>
        </div>

        <footer class="gdt-export-foot">
          <code>${escapeHtml(fileName)}</code>
          <div style="display:flex;gap:8px;">
            <button type="button" class="gdt-btn" data-copy-export="1">${icon('copy', 14)} 클립보드 복사</button>
            <button type="button" class="gdt-btn primary" data-download-export="${escapeHtml(fileName)}">${icon('download', 14)} 파일로 저장</button>
          </div>
        </footer>
      </div>
    </div>
  `;
}
