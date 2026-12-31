/**
 * @gdt/studio — AI Connection Setup Modal
 */

import { icon } from '../icons.js';
import { escapeHtml } from '../shared/html.js';
import type { AiConnectionMode, AiStatusResponse, LocalCliId } from './ai-client.js';

export interface AiModalRenderOptions {
  aiMode: AiConnectionMode;
  selectedCli: LocalCliId;
  aiStatus: AiStatusResponse | null;
  isDesktopApp: boolean;
  workspaceDir?: string;
}

const IS_WINDOWS = /windows/i.test(globalThis.navigator?.userAgent ?? '');

const CLI_INSTALL_GUIDES: ReadonlyArray<{
  id: LocalCliId;
  name: string;
  desc: string;
  installCmd: string;
  loginCmd: string;
}> = [
  {
    id: 'claude',
    name: 'Claude Code',
    desc: 'Claude 계정 로그인',
    installCmd: 'npm install -g @anthropic-ai/claude-code',
    loginCmd: 'claude',
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    desc: 'ChatGPT 계정 로그인',
    installCmd: 'npm install -g @openai/codex',
    loginCmd: 'codex',
  },
  {
    id: 'gemini',
    name: 'Gemini (Antigravity CLI)',
    desc: 'Google 계정 로그인',
    installCmd: IS_WINDOWS
      ? 'irm https://antigravity.google/cli/install.ps1 | iex'
      : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    loginCmd: 'agy',
  },
];

export function renderAiConnectionModalHtml(opts: AiModalRenderOptions): string {
  const { aiMode, selectedCli, aiStatus, isDesktopApp, workspaceDir } = opts;
  const clis = aiStatus?.clis ?? [
    { id: 'claude' as const, label: 'Claude Code CLI', available: false },
    { id: 'codex' as const, label: 'OpenAI Codex CLI', available: false },
    { id: 'gemini' as const, label: 'Gemini (Antigravity CLI)', available: false },
  ];
  const availableCount = clis.filter((c) => c.available).length;
  const conversationAi = clis.find((c) => c.id === 'chat');
  const isHere = conversationAi?.available === true;
  const mcp = aiStatus?.mcp;
  const wsPath = mcp?.workspaceDir ?? workspaceDir ?? '(경로 확인 중)';

  return `
    <div class="gdt-modal-backdrop" data-close-ai-modal="1">
      <div class="gdt-ai-dialog" role="dialog" aria-modal="true" aria-label="AI 연결">
        <div class="gdt-export-head">
          <h2>AI 연결</h2>
          <div class="gdt-ai-head-actions">
            <button type="button" class="gdt-btn xs" data-refresh-ai-status="1" title="설치된 AI 도구 다시 확인">
              ${icon('rotateCcw', 12)} 다시 확인
            </button>
            <button type="button" class="gdt-icon-btn sm" data-close-ai-modal="1" aria-label="닫기">
              ${icon('close', 15)}
            </button>
          </div>
        </div>

        <div class="gdt-ai-body">
          ${
            availableCount === 0 && aiMode !== 'local-engine'
              ? `<div class="gdt-beginner-callout">
                  <div class="callout-text">
                    <strong>설치된 로컬 AI가 없습니다</strong>
                  </div>
                  <button type="button" class="gdt-btn primary xs" data-set-ai-mode="local-engine">바로 체험 모드</button>
                </div>`
              : ''
          }

          <!-- Mode Selector Strip -->
          <div class="gdt-ai-mode-grid">
            <button
              type="button"
              class="gdt-ai-mode-card ${aiMode === 'cli' ? 'active' : ''}"
              data-set-ai-mode="cli"
            >
              <div class="mode-top">
                <span class="mode-badge">추천</span>
                <span class="mode-dot ${availableCount > 0 ? 'is-live' : ''}"></span>
              </div>
              <strong>${conversationAi ? 'AI 도우미' : '로컬 AI CLI'}</strong>
              <p>${conversationAi ? '대화 중인 AI · ' : ''}Claude · Codex · Gemini 직접 호출</p>
            </button>

            <button
              type="button"
              class="gdt-ai-mode-card ${aiMode === 'local-engine' ? 'active' : ''}"
              data-set-ai-mode="local-engine"
            >
              <div class="mode-top">
                <span class="mode-badge">설치 불필요</span>
                <span class="mode-dot is-live"></span>
              </div>
              <strong>바로 체험 모드</strong>
              <p>내장 엔진으로 즉시 생성</p>
            </button>

            <button
              type="button"
              class="gdt-ai-mode-card ${aiMode === 'mcp' ? 'active' : ''}"
              data-set-ai-mode="mcp"
            >
              <div class="mode-top">
                <span class="mode-badge">MCP</span>
                <span class="mode-dot ${mcp?.mcpAvailable ? 'is-live' : ''}"></span>
              </div>
              <strong>외부 AI 연동</strong>
              <p>Cursor · Claude · Antigravity 연동</p>
            </button>
          </div>

          <!-- Path A: Local AI CLI Cards -->
          <section class="gdt-ai-section ${aiMode === 'cli' ? 'is-focused' : ''}">
            <div class="gdt-ai-sec-head">
              <h3>${icon('bolt', 14)} ${conversationAi ? 'AI 도우미' : '로컬 AI CLI'} (${availableCount})</h3>
            </div>
            <div class="gdt-cli-list">
              ${clis
                .map((cli) => {
                  const isSelected = selectedCli === cli.id && aiMode === 'cli';
                  return `
                    <button
                      type="button"
                      class="gdt-cli-row ${isSelected ? 'active' : ''} ${cli.available ? '' : 'is-missing'}"
                      data-select-ai-cli="${cli.id}"
                      ${cli.available ? '' : 'disabled'}
                    >
                      <div class="cli-left">
                        <span class="cli-status-dot ${cli.available ? 'is-live' : ''}"></span>
                        <div>
                          <strong>${escapeHtml(cli.label)}</strong>
                          ${cli.id === 'chat' ? `<small>${isHere ? '이 페이지를 연 대화창의 AI가 작업합니다' : '대화창의 AI가 연결되면 사용할 수 있습니다'}</small>` : ''}
                          ${cli.id !== 'chat' && cli.available && cli.commandPath ? `<small>${escapeHtml(cli.commandPath)}</small>` : ''}
                        </div>
                      </div>
                      <span class="cli-pill ${isSelected ? 'selected' : ''}">
                        ${
                          !cli.available
                            ? cli.id === 'chat' ? '연결 대기' : '미설치'
                            : isSelected
                              ? `${icon('check', 11)} 사용 중`
                              : '선택'
                        }
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            <details class="gdt-install-guide" ${availableCount === 0 ? 'open' : ''}>
              <summary>${icon('spark', 13)} CLI 설치 명령</summary>
              <div class="gdt-install-guide-body">
                <div class="gdt-install-cards">
                  ${CLI_INSTALL_GUIDES.map(
                    (g) => `
                      <div class="gdt-install-card">
                        <div class="ic-head">
                          <strong>${escapeHtml(g.name)}</strong>
                          <button type="button" class="gdt-btn xs" data-copy-text="${escapeHtml(g.installCmd)}">
                            ${icon('copy', 11)} 복사
                          </button>
                        </div>
                        <small>${escapeHtml(g.desc)}</small>
                        <pre><code>${escapeHtml(g.installCmd)}
${escapeHtml(g.loginCmd)}</code></pre>
                      </div>
                    `
                  ).join('')}
                </div>
              </div>
            </details>
          </section>

          <!-- Path B: External Agent MCP Setup -->
          <details class="gdt-ai-section ${aiMode === 'mcp' ? 'is-focused' : ''}" ${aiMode === 'mcp' ? 'open' : ''}>
            <summary class="gdt-mcp-summary">
              <span>${icon('layers', 14)} 외부 AI 연동 (MCP)</span>
              <small>설정 보기</small>
            </summary>
            <div class="gdt-mcp-inner">
              <div class="gdt-mcp-ws-row">
                <span class="ws-lbl">작업 폴더</span>
                <code>${escapeHtml(wsPath)}</code>
                ${
                  isDesktopApp
                    ? `<button type="button" class="gdt-btn xs" data-pick-workspace-folder="1" style="margin-left:auto;">
                        ${icon('folder', 12)} 변경
                      </button>`
                    : ''
                }
              </div>

              ${
                mcp
                  ? `
                    <div class="gdt-mcp-card">
                      <div class="mcp-card-head">
                        <strong>Claude Code</strong>
                        <button
                          type="button"
                          class="gdt-btn xs"
                          data-copy-text="${escapeHtml(mcp.claudeAddCommand)}"
                        >${icon('copy', 11)} 복사</button>
                      </div>
                      <pre><code>${escapeHtml(mcp.claudeAddCommand)}</code></pre>
                    </div>

                    <div class="gdt-mcp-card">
                      <div class="mcp-card-head">
                        <strong>Cursor · Antigravity · MCP JSON</strong>
                        <button
                          type="button"
                          class="gdt-btn xs"
                          data-copy-text="${escapeHtml(mcp.mcpJsonConfig)}"
                        >${icon('copy', 11)} JSON 복사</button>
                      </div>
                      <pre><code>${escapeHtml(mcp.mcpJsonConfig)}</code></pre>
                    </div>
                  `
                  : `<p class="gdt-mcp-offline-note">로컬 서버 연결 시 설정이 생성됩니다.</p>`
              }
            </div>
          </details>
        </div>

        <div class="gdt-export-foot" style="justify-content:flex-end;">
          <button type="button" class="gdt-btn primary sm" data-close-ai-modal="1">완료</button>
        </div>
      </div>
    </div>
  `;
}
