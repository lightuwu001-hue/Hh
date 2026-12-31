/**
 * @gdt/studio — Shared Local AI CLI Runner & External MCP Setup Bridge
 * Used by both Electron desktop main.cjs and Vite dev server so local AI CLIs
 * (claude, codex, gemini through agy) and external MCP agents work identically in dev and .exe.
 */

const { execFileSync, spawn } = require('node:child_process');
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} = require('node:fs');
const { homedir, tmpdir } = require('node:os');
const { basename, dirname, extname, join, resolve } = require('node:path');
const { CHAT_CLI, WAITING_LABEL, chatWorkRoot, runWithChatAgent } = require('./chat-agent.cjs');
const { buildAgyArgs, buildAgyInput, createAgyReader } = require('./antigravity-cli.cjs');
const { runScreenWorkspaceTask } = require('./screen-workspace.cjs');
const { runDesignWorkspaceTask } = require('./design-workspace.cjs');
const { runSoundWorkspaceTask } = require('./sound-workspace.cjs');
const { formatContractForPrompt } = require('./draft-prompts.cjs');
const { runDraftWorkspaceTask } = require('./draft-workspace.cjs');
const { MISSING_CHECKER_WARNING } = require('./token-values.cjs');
const { mockups, readScreens } = require('./workspace-files.cjs');

let visualHelpers = {
  cropReferenceRegions: null,
  captureSpecimenPng: null,
  captureScreen: null,
};

function setVisualHelpers(helpers) {
  if (!helpers || typeof helpers !== 'object') return;
  if (typeof helpers.cropReferenceRegions === 'function') {
    visualHelpers.cropReferenceRegions = helpers.cropReferenceRegions;
  }
  if (typeof helpers.captureSpecimenPng === 'function') {
    visualHelpers.captureSpecimenPng = helpers.captureSpecimenPng;
  }
  if (typeof helpers.captureScreen === 'function') {
    visualHelpers.captureScreen = helpers.captureScreen;
  }
}

/** The AI of the user's conversation, or null in a host it cannot reach */
let chatAgent = null;

function setChatAgent(agent) {
  chatAgent = agent;
}

const CLI_DEFS = [
  {
    id: 'claude',
    label: 'Claude Code CLI',
    bin: 'claude',
    winFallbacks: [join(homedir(), '.local', 'bin', 'claude.exe')],
  },
  {
    id: 'codex',
    label: 'OpenAI Codex CLI',
    bin: 'codex',
    winFallbacks: [
      join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
    ],
  },
  {
    id: 'gemini',
    label: 'Gemini (Antigravity CLI)',
    bin: 'agy',
    winFallbacks: [
      join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'agy', 'bin', 'agy.exe'),
    ],
  },
];

function findExecutable(bin, winFallbacks = []) {
  const isWin = process.platform === 'win32';
  try {
    const out = execFileSync(isWin ? 'where' : 'which', [bin], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
      windowsHide: true,
    });
    const lines = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      // On Windows, prefer .exe or .cmd over extensionless POSIX shims
      const preferred =
        lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0];
      return preferred;
    }
  } catch {
    // Not in PATH; try known user install paths
  }
  if (isWin) {
    for (const candidate of winFallbacks) {
      if (candidate && existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function detectLocalClis() {
  const clis = CLI_DEFS.map((def) => {
    const commandPath = findExecutable(def.bin, def.winFallbacks);
    return {
      id: def.id,
      label: def.label,
      available: Boolean(commandPath),
      commandPath: commandPath || undefined,
    };
  });
  return chatAgent ? [{ ...CHAT_CLI, available: true }, ...clis] : clis;
}

function getAppConfigDir(explicitUserDataDir) {
  if (explicitUserDataDir) return explicitUserDataDir;
  if (process.platform === 'win32' && process.env.APPDATA) {
    return join(process.env.APPDATA, 'GameDesignTokensStudio');
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'GameDesignTokensStudio');
  }
  return join(homedir(), '.config', 'GameDesignTokensStudio');
}

function syncActiveWorkspacePointer(workspaceDir, userDataDir) {
  try {
    const cfgDir = getAppConfigDir(userDataDir);
    mkdirSync(cfgDir, { recursive: true });
    writeFileSync(
      join(cfgDir, 'active-workspace.json'),
      JSON.stringify({ workspaceDir: resolve(workspaceDir), updatedAt: new Date().toISOString() }, null, 2) + '\n',
      'utf8'
    );
  } catch {
    // Non-fatal
  }
}

function resolveMcpSetup(workspaceDir, appRootDir, userDataDir) {
  syncActiveWorkspacePointer(workspaceDir, userDataDir);
  const cfgDir = getAppConfigDir(userDataDir);

  // 1. Packaged .exe bundled single-file MCP server -> copy to persistent userData path
  const bundledMcp = resolve(appRootDir, 'mcp', 'gdt-mcp.cjs');
  const devMcp = resolve(appRootDir, 'packages', 'mcp', 'dist', 'portable.mjs');
  const parentDevMcp = resolve(appRootDir, '..', 'packages', 'mcp', 'dist', 'portable.mjs');

  let mcpServerPath = devMcp;
  if (existsSync(bundledMcp)) {
    const persistentMcp = join(cfgDir, 'mcp', 'gdt-mcp.cjs');
    try {
      mkdirSync(dirname(persistentMcp), { recursive: true });
      const shouldCopy =
        !existsSync(persistentMcp) ||
        statSync(bundledMcp).mtimeMs > statSync(persistentMcp).mtimeMs ||
        statSync(bundledMcp).size !== statSync(persistentMcp).size;
      if (shouldCopy) copyFileSync(bundledMcp, persistentMcp);
      mcpServerPath = persistentMcp;
    } catch {
      mcpServerPath = bundledMcp;
    }
  } else if (existsSync(resolve(appRootDir, 'portable.mjs'))) {
    // The downloaded skill keeps the server next to its other scripts
    mcpServerPath = resolve(appRootDir, 'portable.mjs');
  } else if (existsSync(devMcp)) {
    mcpServerPath = devMcp;
  } else if (existsSync(parentDevMcp)) {
    mcpServerPath = parentDevMcp;
  }

  const normalizedMcp = mcpServerPath.replace(/\\/g, '/');
  const normalizedWs = resolve(workspaceDir).replace(/\\/g, '/');
  const claudeAddCommand = `claude mcp add gdt -- node "${normalizedMcp}" --workspace "${normalizedWs}"`;
  const mcpJsonConfig = JSON.stringify(
    {
      mcpServers: {
        gdt: {
          command: 'node',
          args: [normalizedMcp, '--workspace', normalizedWs],
        },
      },
    },
    null,
    2
  );

  return {
    workspaceDir: resolve(workspaceDir),
    workspaceName: basename(resolve(workspaceDir)),
    mcpServerPath: normalizedMcp,
    mcpAvailable: existsSync(mcpServerPath),
    claudeAddCommand,
    mcpJsonConfig,
  };
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  const candidates = [];

  // 1. Direct JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    candidates.push(trimmed);
  }
  // 2. Fenced ```json ... ``` blocks
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    if (match[1]) candidates.push(match[1].trim());
  }
  // 3. Outermost { ... }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      return JSON.parse(cand);
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const activeChildren = new Set();
const canceledJobIds = new Set();

function killChildProcess(child) {
  if (!child) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    }
  } catch {
    // Fallback to direct kill below
  }
  try {
    child.kill();
  } catch {
    // Ignore kill error
  }
}

function cancelActiveAiTasks(jobId = null) {
  if (jobId) canceledJobIds.add(jobId);
  let count = chatAgent?.cancel(jobId) ?? 0;
  for (const entry of activeChildren) {
    if (jobId && entry.jobId && entry.jobId !== jobId) continue;
    entry.canceled = true;
    killChildProcess(entry.child);
    count += 1;
  }
  return count;
}

function formatElapsedKo(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}분 ${sec}초` : `${sec}초`;
}

function spawnCliCommand(
  cliId,
  commandPath,
  promptText,
  workspaceDir,
  imagePaths = [],
  timeoutMs = 240000,
  effort = null,
  onProgress = null,
  jobId = null,
  /** Prepared folder the CLI may read and edit. Without it the CLI answers in one turn from an empty folder. */
  agentDir = null,
  /** 'create' or 'review', told to the chat agent */
  stage = 'create'
) {
  if (cliId === CHAT_CLI.id) {
    return runWithChatAgent(chatAgent, {
      prompt: promptText,
      workspaceDir,
      imagePaths,
      agentDir,
      jobId,
      stage,
      onProgress: ({ elapsedMs }) => onProgress?.({ detail: formatElapsedKo(elapsedMs), elapsedMs }),
    });
  }
  return new Promise((resolvePromise) => {
    const startMs = Date.now();
    const isCmd = /\.(cmd|bat)$/i.test(commandPath);
    // Single-turn tasks run inside an isolated empty temp directory so Claude/Codex never spend time
    // loading project CLAUDE.md, git history, or exploring workspace files.
    const tempDir = agentDir || mkdtempSync(join(tmpdir(), `gdt-${cliId}-`));
    let codexOutFile = null;

    const validImages = (Array.isArray(imagePaths) ? imagePaths : []).filter(
      (p) => typeof p === 'string' && p.length > 0 && existsSync(p)
    );

    let args = [];
    let stdinText = promptText;
    if (cliId === 'claude') {
      args = [
        '-p',
        '--output-format',
        'stream-json',
        '--verbose',
        '--include-partial-messages',
        '--no-session-persistence',
        '--strict-mcp-config',
      ];
      if (effort) {
        args.push('--effort', effort);
      }
      if (agentDir) {
        // File tools only, no shell or network; acceptEdits auto-approves edits in the prepared folder
        args.push('--tools', 'Read,Write,Edit,Glob,Grep', '--permission-mode', 'acceptEdits');
      } else if (validImages.length > 0) {
        args.push('--tools', 'Read', '--allowedTools', 'Read');
        const readDirs = new Set();
        const wsCustomDir = resolve(workspaceDir, 'gdt-workspace');
        if (existsSync(wsCustomDir)) readDirs.add(wsCustomDir);
        for (const img of validImages) {
          const d = dirname(resolve(img));
          if (existsSync(d)) readDirs.add(d);
        }
        for (const d of readDirs) {
          args.push('--add-dir', d);
        }
      } else {
        // Pure single-turn generation: zero tool boot, zero multi-turn latency
        args.push('--tools', '');
      }
    } else if (cliId === 'codex') {
      codexOutFile = join(tempDir, 'last-message.txt');
      args = [
        'exec',
        '--ignore-user-config',
        '--ignore-rules',
        '--skip-git-repo-check',
        '--ephemeral',
        '--sandbox',
        agentDir ? 'workspace-write' : 'read-only',
        '--json',
        '-c',
        'approval_policy="never"',
        '-o',
        codexOutFile,
      ];
      if (effort) {
        args.push('-c', `model_reasoning_effort="${effort}"`);
      }
      if (agentDir && process.platform === 'win32') {
        // --ignore-user-config drops the user's Windows sandbox choice, and without one Codex refuses every write
        args.push('-c', 'windows.sandbox="unelevated"');
      }
      for (const img of validImages) {
        args.push('-i', img);
      }
      args.push('-');
    } else if (cliId === 'gemini') {
      // In a prepared folder the brief names the pictures, as it does for Claude
      const attached = agentDir ? [] : validImages;
      const imageNames = attached.map((path, i) => `img-${i + 1}${extname(path).toLowerCase() || '.png'}`);
      try {
        attached.forEach((path, i) => copyFileSync(path, join(tempDir, imageNames[i])));
      } catch (err) {
        rmSync(tempDir, { recursive: true, force: true });
        resolvePromise({ ok: false, error: `레퍼런스 이미지를 읽지 못했습니다: ${err.message}`, durationMs: 0 });
        return;
      }
      args = buildAgyArgs({ canWrite: Boolean(agentDir) });
      stdinText = buildAgyInput(promptText, imageNames);
    } else {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
      resolvePromise({ ok: false, error: `지원하지 않는 CLI: ${cliId}`, durationMs: 0 });
      return;
    }

    const child = spawn(commandPath, args, {
      cwd: tempDir,
      shell: isCmd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    const tracker = { child, canceled: false, jobId };
    activeChildren.add(tracker);

    let stdout = '';
    let stderr = '';
    let settled = false;
    let jsonLineBuf = '';
    let codexLastMessage = '';
    let codexErrorText = '';
    let claudeStreamedText = '';
    let claudeAssistantText = '';
    let claudeResultText = '';
    let claudeErrorText = '';
    const agy = createAgyReader();
    let lastProgressAt = 0;
    let latestDetail = 'AI 세션 시작 중';

    // Idle watchdog resets whenever CLI streams output/events; safety ceiling prevents infinite zombies
    const idleTimeoutMs = Math.max(180000, timeoutMs);
    const maxTotalTimeoutMs = agentDir ? 2700000 : Math.max(1200000, idleTimeoutMs * 2);
    let idleTimer = null;

    const cleanup = () => {
      activeChildren.delete(tracker);
      if (!agentDir) {
        try {
          rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // Ignore temp cleanup
        }
      }
    };

    const emitProgress = (detail, force = false) => {
      if (detail) latestDetail = detail;
      if (typeof onProgress !== 'function') return;
      const now = Date.now();
      if (!force && now - lastProgressAt < 750) return;
      lastProgressAt = now;
      const elapsedMs = now - startMs;
      const textBytes =
        cliId === 'claude'
          ? claudeStreamedText.length || claudeResultText.length
          : cliId === 'codex'
            ? codexLastMessage.length
            : agy.run.text.length;
      try {
        onProgress({
          detail: `${latestDetail} · ${formatElapsedKo(elapsedMs)}`,
          rawDetail: latestDetail,
          elapsedMs,
          bytes: textBytes,
        });
      } catch {
        // Ignore progress listener error
      }
    };

    const heartbeatTimer = setInterval(() => {
      if (settled) return;
      emitProgress(latestDetail, true);
    }, 5000);

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearInterval(heartbeatTimer);
      if (idleTimer) clearTimeout(idleTimer);
      clearTimeout(maxTimer);
      cleanup();
      resolvePromise({ ...result, durationMs: Date.now() - startMs });
    };

    const resetIdleWatchdog = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        killChildProcess(child);
        finish({
          ok: false,
          error: `${cliId} CLI가 ${Math.round(idleTimeoutMs / 1000)}초 동안 응답 신호가 없어 중단되었습니다.`,
        });
      }, idleTimeoutMs);
    };

    const maxTimer = setTimeout(() => {
      killChildProcess(child);
      finish({
        ok: false,
        error: `${cliId} CLI 전체 작업 시간이 한도(${Math.round(maxTotalTimeoutMs / 1000)}초)를 초과했습니다.`,
      });
    }, maxTotalTimeoutMs);

    resetIdleWatchdog();

    const handleClaudeJsonLine = (trimmed) => {
      if (!trimmed.startsWith('{')) return;
      try {
        const ev = JSON.parse(trimmed);
        if (ev.type === 'system' && (!ev.subtype || ev.subtype === 'init')) {
          emitProgress('AI 세션 연결됨', true);
        } else if (ev.type === 'stream_event' && ev.event) {
          const se = ev.event;
          if (se.type === 'content_block_start') {
            if (se.content_block?.type === 'thinking') {
              emitProgress('AI 추론 중', true);
            } else if (se.content_block?.type === 'text') {
              emitProgress('응답 작성 시작', true);
            } else if (se.content_block?.type === 'tool_use') {
              const writes = ['Write', 'Edit'].includes(se.content_block.name);
              emitProgress(writes ? '화면 파일 작성 중' : '기존 작업물 살펴보는 중', true);
            }
          } else if (se.type === 'content_block_delta' && se.delta) {
            if (se.delta.type === 'thinking_delta') {
              emitProgress('AI 추론 중');
            } else if (se.delta.type === 'text_delta' && typeof se.delta.text === 'string') {
              claudeStreamedText += se.delta.text;
              const kb = Math.max(1, Math.round(Buffer.byteLength(claudeStreamedText, 'utf8') / 1024));
              emitProgress(`응답 작성 중 (${kb}KB)`);
            }
          }
        } else if (ev.type === 'assistant' && Array.isArray(ev.message?.content)) {
          const joined = ev.message.content
            .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
            .map((b) => b.text)
            .join('');
          if (joined) {
            claudeAssistantText = joined;
            const kb = Math.max(1, Math.round(Buffer.byteLength(joined, 'utf8') / 1024));
            emitProgress(`응답 수신 중 (${kb}KB)`);
          }
        } else if (ev.type === 'result') {
          if (typeof ev.result === 'string' && ev.result.trim()) {
            claudeResultText = ev.result;
          }
          if (ev.is_error) {
            claudeErrorText =
              typeof ev.result === 'string' && ev.result.trim()
                ? ev.result.trim()
                : 'Claude CLI가 오류를 반환했습니다.';
          } else {
            emitProgress('응답 수신 완료', true);
          }
        }
      } catch {
        // Ignore non-JSON stdout lines
      }
    };

    const handleCodexJsonLine = (trimmed) => {
      if (!trimmed.startsWith('{')) return;
      try {
        const ev = JSON.parse(trimmed);
        if (ev.type === 'thread.started') {
          emitProgress('AI 세션 연결됨', true);
        } else if (ev.type === 'turn.started') {
          emitProgress('AI 추론 및 작성 중', true);
        } else if (ev.type === 'item.started' || ev.type === 'item.updated' || ev.type === 'item.completed') {
          const item = ev.item;
          if (item?.type === 'reasoning') {
            emitProgress('AI 추론 중');
          } else if (item?.type === 'file_change') {
            emitProgress('화면 파일 작성 중', true);
          } else if (item?.type === 'command_execution') {
            emitProgress('기존 작업물 살펴보는 중', true);
          } else if (item?.type === 'agent_message' && typeof item.text === 'string') {
            codexLastMessage = item.text;
            if (ev.type === 'item.completed') {
              emitProgress('응답 수신 완료', true);
            } else {
              const kb = Math.max(1, Math.round(Buffer.byteLength(item.text, 'utf8') / 1024));
              emitProgress(`응답 작성 중 (${kb}KB)`);
            }
          }
        } else if (ev.type === 'error' || ev.type === 'turn.failed') {
          const msg = ev.error?.message || ev.message || '';
          if (msg) codexErrorText = String(msg);
        }
      } catch {
        // Ignore non-JSON stdout lines
      }
    };

    const handleAgyJsonLine = (trimmed) => {
      const happened = agy.readLine(trimmed);
      if (happened === 'start') emitProgress('AI 세션 연결됨', true);
      else if (happened === 'write') emitProgress('화면 파일 작성 중', true);
      else if (happened === 'read') emitProgress('기존 작업물 살펴보는 중', true);
      else if (happened === 'end') emitProgress('응답 수신 완료', true);
      else if (happened === 'text') {
        const kb = Math.max(1, Math.round(Buffer.byteLength(agy.run.text, 'utf8') / 1024));
        emitProgress(`응답 작성 중 (${kb}KB)`);
      }
    };
    const handleJsonLine = { claude: handleClaudeJsonLine, codex: handleCodexJsonLine, gemini: handleAgyJsonLine }[cliId];

    // A letter can be split over two chunks
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      const str = String(chunk);
      stdout += str;
      resetIdleWatchdog();

      jsonLineBuf += str;
      const lines = jsonLineBuf.split(/\r?\n/);
      jsonLineBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) handleJsonLine(trimmed);
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
      resetIdleWatchdog();
    });
    child.on('error', (err) => {
      finish({ ok: false, error: `${cliId} 실행 실패: ${err.message}` });
    });
    child.on('close', (code) => {
      if (tracker.canceled) {
        finish({ ok: false, canceled: true, error: 'AI 요청이 사용자에 의해 취소되었습니다.' });
        return;
      }
      if (jsonLineBuf.trim()) handleJsonLine(jsonLineBuf.trim());
      let outputText = stdout.trim();
      if (cliId === 'claude') {
        outputText = (claudeResultText || claudeAssistantText || claudeStreamedText || stdout).trim();
      } else if (cliId === 'codex') {
        if (codexLastMessage) outputText = codexLastMessage.trim();
        if (codexOutFile && existsSync(codexOutFile)) {
          try {
            const fromFile = readFileSync(codexOutFile, 'utf8').trim();
            if (fromFile) outputText = fromFile;
          } catch {
            // Keep parsed stdout
          }
        }
      } else if (cliId === 'gemini') {
        outputText = agy.run.text.trim();
      }
      const isCutOff = cliId === 'gemini' && !agy.run.ended;
      if (code !== 0 || agy.run.error || isCutOff || (cliId === 'claude' && claudeErrorText && !outputText)) {
        finish({
          ok: false,
          error:
            claudeErrorText ||
            codexErrorText ||
            agy.run.error ||
            stderr.trim() ||
            (isCutOff && 'Gemini의 답이 끝나기 전에 끊겼습니다.') ||
            outputText.replace(/\s+/g, ' ').slice(0, 220) ||
            `${cliId} CLI가 종료 코드 ${code}로 실패했습니다. 터미널에서 로그인 상태를 확인해 주세요.`,
        });
        return;
      }
      finish({ ok: true, rawText: outputText, stderr: stderr.trim() });
    });

    // A CLI that quits at once breaks the pipe; 'close' reports why it quit
    child.stdin.on('error', () => {});
    try {
      child.stdin.write(stdinText, 'utf8');
      child.stdin.end();
    } catch (err) {
      finish({ ok: false, error: `stdin 전송 실패: ${err.message}` });
    }
  });
}

function buildCliImageInstruction(cliId, imageCount) {
  // The AI of the conversation works with its own tools: it opens the images and saves its answer as a file
  if (cliId === CHAT_CLI.id) {
    return imageCount <= 0
      ? 'There are no images for this work.'
      : 'VISION RULE: The images listed under IMAGES above are files. Open EVERY filePath that is not already attached and directly inspect the actual UI chrome pixels in every image before answering.';
  }
  if (imageCount <= 0) {
    return 'TOOL RULE: Do NOT run any tools or shell commands; respond immediately in a single turn.';
  }
  if (cliId === 'claude') {
    return 'CRITICAL TOOL RULE: You MUST call the Read tool on EVERY filePath listed under IMAGES above BEFORE writing your answer so you directly inspect the actual UI pixels. Do NOT skip Read and do NOT call any other tool.';
  }
  if (cliId === 'gemini') {
    return 'VISION RULE: The attached images (@img-1, @img-2, ...) match the exact order listed under IMAGES above. Directly inspect the actual UI chrome pixels in every image before answering.';
  }
  return 'VISION RULE: The attached images match the exact order listed under IMAGES above. Directly inspect the actual UI chrome pixels in every image before answering.';
}

function buildStyleContractPrompt(payload, workspaceDir, cliId, resolvedImageRefs = []) {
  const { prompt, feedback = '', styleContract: prevContract = null, round = 1 } = payload || {};
  const imageLines = resolvedImageRefs.map(
    (img, i) =>
      `- Image ${i + 1}: "${img.name}" | userFocus=${img.intent || 'all'}${img.note ? ` | note="${img.note}"` : ''} | filePath="${img.absPath}"`
  );
  const hasImages = imageLines.length > 0;

  return `You are a Principal Game UI Art Director & Visual Grammar Reverse-Engineer.
Your sole job is to extract a razor-sharp, CSS/SVG-implementable **Game UI Style Contract** from the user's reference image(s) and/or named game brief — capturing BOTH the EXACT shared UI craft grammar AND a mutually distinct 4-option variation matrix (A/B/C/D) within that same style family!

USER BRIEF:
${prompt || '(No text provided; reverse-engineer directly from the attached reference UI screenshots)'}

IMAGES (UI reference screenshots):
${hasImages ? imageLines.join('\n') : '(none — derive from the named game/genre brief above)'}

${buildCliImageInstruction(cliId, resolvedImageRefs.length)}

ROUND: ${round}
PREVIOUS ROUND CONTRACT (refine if user gave follow-up feedback):
${prevContract ? formatContractForPrompt(prevContract) : '(initial extraction)'}

USER FOLLOW-UP FEEDBACK:
${feedback || '(Initial round)'}

EXTRACTION RULES (CRITICAL):
1. **IGNORE GAME-WORLD BACKGROUNDS — INSPECT PURE UI CHROME ONLY**:
   - In game screenshots, 70-85% of pixels are scenery, sky, characters, or illustrations. NEVER sample or mimic background scenery colors or illustration palettes!
   - Focus 100% on the actual **UI chrome**: window frames, title bars, tabs, buttons, gauges/bars, inventory/skill slots, badges, dividers, and UI typography.
   - If multiple screenshots are provided, extract the **invariant UI grammar** shared across screens while ignoring screen-specific content.
   - If NO image is provided and a specific game/franchise is named, reverse-engineer that game's **real in-game menus, panels, HUD, buttons, gauges, and frames** at exact CSS/SVG implementation detail (NOT its box-art/logo colors alone).
2. **ZERO IP CONTENT COPYING**:
   - NEVER include proper nouns, character names, lore, currencies, town/shop names, or IP-specific icon motifs in the contract. Describe ONLY pure visual craft, geometry, materiality, and CSS/SVG construction rules.
3. **CONCRETE CSS-LEVEL SPECIFICITY (NO VAGUE ADJECTIVES)**:
   - Bad: "nice blue glossy button with clean border"
   - Good: "outer 1.5px #1f3c68 keyline + top-half glossy gradient (#6ecbff 0% -> #2c88e0 48%, sharp sheen break at 50% -> #1f6fc4 100%) + inset 0 1px 0 rgba(255,255,255,0.75) + 3px bottom lip #184b8c + 1px dark text outline"
   - Explicitly inspect and specify multi-layer borders (outer keyline / rim / inner highlight / recessed well), corner geometry (exact px radius, chamfer cut, skew deg, pixel steps), corner ornaments (SVG bracket/filigree/rivet/notch/none), shadow model (hard offset vs soft elevation vs bevel lip vs glow), gloss stops, surface texture, and typography (weight, letter-spacing, uppercase/tabular numbers, text-stroke/text-shadow).
4. **EXPLICIT FORBIDDEN ANTI-PATTERNS**:
   - List 4-6 generic web/SaaS CSS habits that would DESTROY this game's authentic UI feel (e.g., "single 1px flat gray border", "wide diffuse SaaS drop-shadow", "flat unstyled matte buttons without top sheen/lip", "generic pill rounded corners").
5. **SEPARATE OBSERVED VS. INFERRED**:
   - Put pixel-verified visual facts under "observed" and extrapolated rules (e.g., disabled state or webfont closest match) under "inferred".
6. **UI REGION BOUNDING BOXES ("uiRegions")**:
   - ${hasImages ? 'Return 1 to 3 normalized bounding boxes (0.0..1.0) tightly cropping the MOST characteristic UI chrome regions (e.g., panel frame + header, button/tab bar, gauge/slot cluster) while excluding game-world scenery. Use 0-based "refIndex".' : 'Return an empty array [] because no reference image is attached.'}
7. **4-WAY VARIATION MATRIX ("variationBriefs") — PREVENT 4 IDENTICAL DRAFTS (CRITICAL)**:
   - Four downstream workers will build Options A, B, C, and D in parallel. If you only give them one rigid palette and one rigid recipe, all 4 drafts will collapse into clones!
   - Define concrete, style-authentic **variationBriefs** for A, B, C, and D that ALL unmistakably belong to this exact game UI style family (same core craft identity & anti-patterns) while looking **immediately distinct at thumbnail size**:
     * **A (정통 기준안)**: 1:1 faithful canonical implementation of \`uiPalette\`, \`frameStack\`, and \`materialAndLight\`.
     * **B (경량 · 고밀도 모던 정제)**: Same core style DNA, but specify concrete slimmer border/radius px, cleaner desaturated neutral surface Hexes, stripped secondary ornaments, reduced bevel depth, and tighter compact HUD density.
     * **C (장식 · 재질 · 입체감 극대화)**: Same core style DNA, but specify concrete richer highlight/shadow Hex range, deeper multi-rim bevel/lip px, heightened gloss/texture/metallic stops, explicit SVG corner ornaments/dividers, and airier showcase framing.
     * **D (명도/배색 반전 · 대담한 실루엣 변주)**: Keep the iconic border/typography grammar, but explicitly **invert lightness polarity** (light frame -> deep dark/obsidian Hexes, OR dark frame -> crisp light/ivory Hexes) and pivot accent hierarchy + stronger silhouette/keyline emphasis + asymmetric side-rail composition.

OUTPUT:
Return ONLY a single valid JSON object (no surrounding prose) matching:
{
  "sourceSummary": "참고 UI 크롬 조형 언어 한 줄 요약 (한국어, IP 고유명사 제외)",
  "designThesis": "이 UI를 한눈에 알아볼 수 있게 만드는 핵심 조형 공식 1-2문장 (한국어)",
  "uiPalette": {
    "outerKeyline": "#...",
    "frameFill": "#...",
    "innerHighlight": "#...",
    "insetWell": "#...",
    "cardFill": "#...",
    "activeAccent": "#...",
    "secondaryAccent": "#...",
    "mutedFill": "#...",
    "textPrimary": "#...",
    "textSecondary": "#...",
    "textStroke": "#... or none"
  },
  "frameStack": {
    "borderLayers": "외곽선 -> 본체 림 -> 내부 하이라이트 -> 인셋 웰 적층 두께·색상·순서",
    "cornerGeometry": "정확한 라운드 px / 챔퍼 컷 px / 스큐 각도 deg / 픽셀 계단 규격",
    "cornerOrnament": "코너 장식 형태 (SVG 브래킷/리벳/필리그리/다이아몬드/노치/없음) 및 크기·색상",
    "shadowAndBevel": "그림자·입체감 공식 (하드 섀도우 px / 하단 베벨 립 px / 내부 음영 / 글로우)",
    "dividerStyle": "구분선 구조 (실선/이중선/엠보스 홈/점선/중앙 장식 등)"
  },
  "materialAndLight": {
    "materiality": "표면 재질 (글로시 플라스틱/브러시드 메탈/양피지/반투명 글래스/매트 페이퍼/픽셀 등)",
    "lightDirection": "광원 방향 및 명암 대비 방식",
    "glossOrGradient": "정확한 그라데이션 방향·색상 스톱·광택 끊김 위치(%)",
    "surfaceTexture": "미세 패턴/노이즈/스캔라인/하프톤/리넨/없음",
    "transparency": "불투명/반투명 알파 및 블러 px"
  },
  "componentRecipes": {
    "header": "타이틀바/헤더 영역의 배경·테두리·하이라이트·닫기 버튼 조형 레시피",
    "tabs": "활성 탭 vs 비활성 탭의 형태·겹침·하이라이트·구분 방식",
    "primaryButton": "주 액션 버튼의 다중 테두리·광택·하단 립·텍스트 스타일",
    "secondaryButton": "보조/비활성 버튼의 표면·테두리·대비 처리",
    "gauges": "게이지 트랙(인셋 홈)·채움(그라데이션/분절 눈금/하이라이트)·수치 표시 방식",
    "slots": "슬롯 소켓(인셋 깊이/코너/내부 그라데이션) 및 선택 상태(글로우/이중 프레임/코너 마커)",
    "badgeAndCounter": "배지·레벨 태그·수치 카운터 캡슐의 형태·테두리·배경",
    "typography": "추천 Google Font/서체 분류, 굵기, 자간, 숫자 표기(tabular/mono), 텍스트 외곽선/그림자 공식"
  },
  "forbiddenAntiPatterns": [
    "금지할 범용 웹 습관 1",
    "금지할 범용 웹 습관 2",
    "금지할 범용 웹 습관 3",
    "금지할 범용 웹 습관 4"
  ],
  "observedVsInferred": {
    "observed": ["이미지/실제 UI에서 직접 확인된 핵심 시각 사실 3-5개"],
    "inferred": ["보완 추론한 서체/비활성 상태/여백 규칙 1-3개"]
  },
  "uiRegions": [
    { "refIndex": 0, "label": "UI 프레임·헤더 영역", "x": 0.1, "y": 0.1, "w": 0.5, "h": 0.6 }
  ],
  "variationBriefs": {
    "A": {
      "label": "정통 기준안 짧은 스타일명",
      "keepInvariants": "A안이 1:1 충실히 유지할 핵심 문법",
      "paletteShift": "원본 uiPalette 그대로 (구체 Hex 요약)",
      "geometryAndOrnament": "원본 코너/테두리/장식 정석 규격",
      "surfaceAndDepth": "원본 광택/재질/입체감 정석 규격",
      "layoutAndDensity": "균형 잡힌 클래식 2컬럼 윈도우 구성",
      "mustDifferFrom": "B/C/D의 기준점이 되는 정통 원형"
    },
    "B": {
      "label": "경량 · 고밀도 정제안 짧은 스타일명",
      "keepInvariants": "유지할 스타일 패밀리 핵심 요소",
      "paletteShift": "정제된 중립 표면 + 고대비 키라인/강조 구체 Hex 제안",
      "geometryAndOrnament": "슬림 테두리·축소 코너/장식 절제 구체 px",
      "surfaceAndDepth": "광택·베벨 부피 축소, 선명한 플랫/로우베벨 깊이",
      "layoutAndDensity": "컴팩트 인라인 헤더 + 가로 4슬롯 스트립 + 촘촘한 HUD 밀도",
      "mustDifferFrom": "A보다 훨씬 가볍고 촘촘하며, C보다 장식이 절제되고, D와 명도 극성이 다름"
    },
    "C": {
      "label": "장식 · 재질 극대화안 짧은 스타일명",
      "keepInvariants": "유지할 스타일 패밀리 핵심 요소",
      "paletteShift": "깊은 인셋 음영 + 풍부한 하이라이트/보조광 구체 Hex 제안",
      "geometryAndOrnament": "이중/삼중 림 + 두꺼운 하단 립 + 인라인 SVG 코너 장식·구분선",
      "surfaceAndDepth": "극대화된 재질 텍스처·광택 브레이크·깊은 소켓/입체 섀도우",
      "layoutAndDensity": "장식형 크레스트 헤더 + 여유로운 공예 쇼케이스 배치",
      "mustDifferFrom": "A보다 확연히 입체·장식적이고, B와 정반대의 촉각적 무게감"
    },
    "D": {
      "label": "명도 반전 · 대담한 실루엣 변주안 짧은 스타일명",
      "keepInvariants": "유지할 스타일 패밀리 핵심 프레임/서체 문법",
      "paletteShift": "A안과 반대 명도 극성(라이트↔다크 반전) 및 주/보조 강조 스왑 구체 Hex 제안",
      "geometryAndOrnament": "강한 키라인 대비 + 실루엣/코너 각도 강조",
      "surfaceAndDepth": "반전 표면 위 고대비 발광/인셋 깊이 처리",
      "layoutAndDensity": "좌측 세로 탭 레일 + 우측 비대칭 스플릿 메인 패널",
      "mustDifferFrom": "A/B/C와 한눈에 명도·배색·구도가 완전히 다른 대담한 대안"
    }
  }
}`;
}

function buildMaterializePrompt(payload) {
  const { prompt, mixedPillars, conceptStyleReference } = payload || {};

  return `You are a Principal Game UI Systems Designer materializing a confirmed Stage 01 Game UI concept into a polished W3C DTCG Game Design Token spec.
Respond immediately in a SINGLE turn with compact valid JSON only (no tools, no markdown outside JSON).

CONCEPT BRIEF:
${prompt || '(Not specified)'}

CONFIRMED 5-PILLAR DIRECTION:
${JSON.stringify(mixedPillars)}
${
  conceptStyleReference?.styleContract
    ? `\nCONFIRMED UI STYLE CONTRACT:\n${formatContractForPrompt(conceptStyleReference.styleContract).slice(0, 3000)}\n`
    : ''
}${
  conceptStyleReference?.previewCss
    ? `\nCONFIRMED CONCEPT VISUAL CSS REFERENCE:\n${String(conceptStyleReference.previewCss).slice(0, 3000)}\n`
    : ''
}
NOTE: The token engine automatically derives all visual and UX choreography tokens (color, opacity, typography, shape, surface, spacing, layer, elevation, scrim, interaction states, motion In/Loop/Out, audio) from "pillars".
Your job is ONLY to:
1. Refine "pillars" so they faithfully preserve the confirmed concept's visual palette, typography, container styling, surface feel, and readable text contrast.
2. Add 5 to 10 high-impact "tokenOverrides" matching the confirmed visual concept's tactile & UX feel (choose from:
   - Visual: "color.surface.inset", "color.surface.elevated", "color.surface.hudBackplate", "color.border.subtle", "color.border.focus", "sizing.control.md"
   - Layer/Elevation/Scrim: "elevation.2" ({ offsetY, blurPx, spreadPx, opacity, hardEdge }), "scrim.medium" ({ dimOpacity, blurPx })
   - Interaction State Deltas: "interaction.hover" / "interaction.pressed" ({ lightnessDelta, scale, offsetYPx, borderBoost, ringWidthPx, ringOffsetPx, glowIntensity, opacity, saturationScale })
   - Animation In/Loop/Out: "motion.in.panel" / "motion.out.panel" ({ durationMs, easing: [x1,y1,x2,y2], offsetYPx, scaleFrom, staggerMs }), "motion.loop.focus" / "motion.loop.attention" ({ periodMs, restIntervalMs, amplitude, waveform: "sine"|"pulse"|"sweep"|"stepped", phaseOffsetMs, reducedMotionFallback: "static"|"opacityOnly"|"borderOnly" })
).
Color values may be hex strings ("#1A2438") or { "l": number, "c": number, "h": number, "alpha"?: number }. Dimension overrides MUST be { "value": number, "unit": "px" }.

Return ONLY valid JSON:
{
  "summary": "구체화 요약 (한국어 1문장)",
  "pillars": { ...refined DraftPillars... },
  "tokenOverrides": {
    "color.surface.hudBackplate": "#1A2438",
    "scrim.medium": { "dimOpacity": 0.54, "blurPx": 6 }
  }
}`;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexStringToOklch(hexStr) {
  if (typeof hexStr !== 'string') return null;
  const cleaned = hexStr.trim().replace(/^#/, '');
  let r, g, b, alpha;
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
  } else if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16) / 255;
    g = parseInt(cleaned.slice(2, 4), 16) / 255;
    b = parseInt(cleaned.slice(4, 6), 16) / 255;
  } else if (/^[0-9a-f]{8}$/i.test(cleaned)) {
    r = parseInt(cleaned.slice(0, 2), 16) / 255;
    g = parseInt(cleaned.slice(2, 4), 16) / 255;
    b = parseInt(cleaned.slice(4, 6), 16) / 255;
    alpha = parseInt(cleaned.slice(6, 8), 16) / 255;
  } else {
    return null;
  }

  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bLab = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const C = Math.sqrt(a * a + bLab * bLab);
  let h = (Math.atan2(bLab, a) * 180) / Math.PI;
  if (h < 0) h += 360;

  const out = {
    l: Math.max(0.02, Math.min(0.99, Number(L.toFixed(3)))),
    c: Math.max(0, Math.min(0.35, Number(C.toFixed(3)))),
    h: Number((C < 0.0005 ? 0 : h).toFixed(1)),
  };
  if (alpha !== undefined && alpha < 0.995) {
    out.alpha = Math.max(0.05, Math.min(1, Number(alpha.toFixed(2))));
  }
  return out;
}

function normalizeOklch(v, fallback) {
  if (typeof v === 'string') {
    const converted = hexStringToOklch(v);
    if (converted) return converted;
    return fallback;
  }
  if (!v || typeof v !== 'object') return fallback;
  if (typeof v.hex === 'string') {
    const converted = hexStringToOklch(v.hex);
    if (converted) return converted;
  }
  const l = Number(v.l);
  const c = Number(v.c);
  const h = Number(v.h);
  if (!Number.isFinite(l) || !Number.isFinite(c) || !Number.isFinite(h)) return fallback;
  const out = {
    l: Math.max(0.03, Math.min(0.985, Number(l.toFixed(3)))),
    c: Math.max(0, Math.min(0.32, Number(c.toFixed(3)))),
    h: Number((((h % 360) + 360) % 360).toFixed(1)),
  };
  if (v.alpha !== undefined && Number.isFinite(Number(v.alpha))) {
    out.alpha = Math.max(0.05, Math.min(1, Number(Number(v.alpha).toFixed(2))));
  }
  return out;
}

function sanitizeDraftHtml(html) {
  if (typeof html !== 'string' || !html.trim()) return undefined;
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(object|embed|meta|link|base)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

/** An @import; comments and strings are matched so that they stay, and font URLs hold semicolons of their own */
const CSS_IMPORT =
  /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|@import\b(?:url\([^)]*(?:\)|$)|"[^"]*"|'[^']*'|[^;"'])+;?/gi;
const FONT_IMPORT = /^@import\s*(?:url\(\s*)?["']?https:\/\/(?:fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net)\//i;

function sanitizeDraftCss(css) {
  if (typeof css !== 'string' || !css.trim()) return undefined;
  return css
    .replace(/<\/style>/gi, '')
    .replace(CSS_IMPORT, (m) => (m.startsWith('@') && !FONT_IMPORT.test(m) ? '' : m))
    .replace(/expression\s*\(/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

function sanitizeFontImports(urls) {
  if (!Array.isArray(urls)) return undefined;
  const safe = urls
    .map((u) => String(u || '').trim())
    .filter((u) =>
      /^https:\/\/(fonts\.googleapis\.com|cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)\//i.test(u)
    );
  return safe.length > 0 ? safe : undefined;
}

/** Same rules as sanitizeCustomScreenHtml in packages/renderer-web/src/stage-renderer.ts */
function sanitizeScreenHtml(html) {
  if (typeof html !== 'string' || !html.trim()) return undefined;
  return html
    // Comments stay whole, so a tag named in one does not take the markup up to the next closing tag with it
    .replace(/<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<(script|style)\b[^>]*>[\s\S]*?<\/\1\b[^>]*(?:>|$)/gi, (m) => (m.startsWith('<!--') ? m : ''))
    .replace(/<\/?(?:script|iframe|object|embed|meta|link|base|style)\b[^>]*>/gi, '')
    .replace(/(?:href|src|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '')
    .trim();
}

function sanitizeScreenCss(css) {
  if (typeof css !== 'string' || !css.trim()) return undefined;
  return css
    .replace(/<\/style>/gi, '')
    .replace(CSS_IMPORT, (m) => (m.startsWith('@') ? '' : m))
    .replace(/expression\s*\(/gi, 'blocked(')
    .replace(/javascript\s*:/gi, '')
    .trim();
}

function sanitizeScreenJs(js) {
  if (typeof js !== 'string' || !js.trim()) return undefined;
  return js
    .replace(/<\/script/gi, '<\\/script')
    .trim();
}

function pickCleanStringRecord(obj, allowedKeys, maxLen = 420) {
  if (!obj || typeof obj !== 'object') return {};
  const out = {};
  for (const key of allowedKeys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      out[key] = val.trim().slice(0, maxLen);
    }
  }
  return out;
}

function normalizeStyleContract(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const sourceSummary = typeof raw.sourceSummary === 'string' ? raw.sourceSummary.trim().slice(0, 320) : '';
  const designThesis = typeof raw.designThesis === 'string' ? raw.designThesis.trim().slice(0, 500) : '';

  const uiPalette = pickCleanStringRecord(
    raw.uiPalette,
    [
      'outerKeyline',
      'frameFill',
      'innerHighlight',
      'insetWell',
      'cardFill',
      'activeAccent',
      'secondaryAccent',
      'mutedFill',
      'textPrimary',
      'textSecondary',
      'textStroke',
    ],
    120
  );

  const frameStack = pickCleanStringRecord(
    raw.frameStack,
    ['borderLayers', 'cornerGeometry', 'cornerOrnament', 'shadowAndBevel', 'dividerStyle'],
    420
  );

  const materialAndLight = pickCleanStringRecord(
    raw.materialAndLight,
    ['materiality', 'lightDirection', 'glossOrGradient', 'surfaceTexture', 'transparency'],
    420
  );

  const componentRecipes = pickCleanStringRecord(
    raw.componentRecipes,
    ['header', 'tabs', 'primaryButton', 'secondaryButton', 'gauges', 'slots', 'badgeAndCounter', 'typography'],
    460
  );

  const forbiddenAntiPatterns = Array.isArray(raw.forbiddenAntiPatterns)
    ? raw.forbiddenAntiPatterns
        .map((s) => (typeof s === 'string' ? s.trim().slice(0, 220) : ''))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  const observed = Array.isArray(raw.observedVsInferred?.observed)
    ? raw.observedVsInferred.observed
        .map((s) => (typeof s === 'string' ? s.trim().slice(0, 240) : ''))
        .filter(Boolean)
        .slice(0, 6)
    : [];

  const inferred = Array.isArray(raw.observedVsInferred?.inferred)
    ? raw.observedVsInferred.inferred
        .map((s) => (typeof s === 'string' ? s.trim().slice(0, 240) : ''))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const uiRegions = [];
  if (Array.isArray(raw.uiRegions)) {
    for (const region of raw.uiRegions) {
      if (!region || typeof region !== 'object') continue;
      const refIndex = Math.max(0, Math.floor(Number(region.refIndex) || 0));
      const x = Number(region.x);
      const y = Number(region.y);
      const w = Number(region.w);
      const h = Number(region.h);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) continue;
      const cx = Math.max(0, Math.min(0.96, x));
      const cy = Math.max(0, Math.min(0.96, y));
      const cw = Math.max(0, Math.min(1 - cx, w));
      const ch = Math.max(0, Math.min(1 - cy, h));
      if (cw < 0.04 || ch < 0.04) continue;
      uiRegions.push({
        refIndex,
        label: typeof region.label === 'string' && region.label.trim() ? region.label.trim().slice(0, 80) : `UI 영역 ${uiRegions.length + 1}`,
        x: Number(cx.toFixed(4)),
        y: Number(cy.toFixed(4)),
        w: Number(cw.toFixed(4)),
        h: Number(ch.toFixed(4)),
      });
      if (uiRegions.length >= 3) break;
    }
  }

  const variationBriefs = {};
  if (raw.variationBriefs && typeof raw.variationBriefs === 'object') {
    for (const letter of ['A', 'B', 'C', 'D']) {
      const candidate = raw.variationBriefs[letter] ?? raw.variationBriefs[letter.toLowerCase()];
      const cleaned = pickCleanStringRecord(
        candidate,
        [
          'label',
          'keepInvariants',
          'paletteShift',
          'geometryAndOrnament',
          'surfaceAndDepth',
          'layoutAndDensity',
          'mustDifferFrom',
        ],
        320
      );
      if (Object.keys(cleaned).length > 0) {
        variationBriefs[letter] = cleaned;
      }
    }
  }

  const hasSubstance =
    Boolean(sourceSummary) ||
    Boolean(designThesis) ||
    Object.keys(uiPalette).length >= 2 ||
    Object.keys(frameStack).length >= 2 ||
    Object.keys(componentRecipes).length >= 2;
  if (!hasSubstance) return null;

  return {
    sourceSummary: sourceSummary || '레퍼런스 UI 조형 문법',
    designThesis: designThesis || sourceSummary || '레퍼런스 UI 크롬의 테두리 적층과 재질 문법을 재현합니다.',
    uiPalette,
    frameStack,
    materialAndLight,
    componentRecipes,
    forbiddenAntiPatterns,
    ...(observed.length > 0 || inferred.length > 0 ? { observedVsInferred: { observed, inferred } } : {}),
    ...(uiRegions.length > 0 ? { uiRegions } : {}),
    ...(Object.keys(variationBriefs).length > 0 ? { variationBriefs } : {}),
  };
}

const VALID_CONTAINERS = new Set(['solid', 'outlined', 'glass', 'beveled', 'hardShadow', 'minimal']);
const VALID_SILHOUETTES = new Set(['rect', 'rounded', 'chamfer', 'notch', 'octagon', 'skew']);
const VALID_INNER = new Set(['none', 'solid', 'dashed', 'double', 'stitch']);
const VALID_ORNAMENTS = new Set(['none', 'bracket', 'diamond', 'tack', 'filigree', 'rune', 'stepped', 'crosshair']);
const VALID_DIVIDERS = new Set(['line', 'perforated', 'diamondRule', 'techTick', 'ornateCrest']);
const DIVIDER_SYNONYMS = { fade: 'diamondRule', ornament: 'ornateCrest', double: 'line' };
const VALID_PATTERNS = new Set(['none', 'diagonalHatch', 'scanline', 'linen', 'noise', 'halftone', 'arcaneGrid']);

function normalizeDraftPillars(raw, fallback) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const pal = p.color?.palette || {};
  const fbPal = fallback?.color?.palette || {
    canvas: { l: 0.14, c: 0.015, h: 240 },
    panel: { l: 0.2, c: 0.02, h: 240 },
    card: { l: 0.26, c: 0.02, h: 240 },
    border: { l: 0.42, c: 0.035, h: 240 },
    text: { l: 0.96, c: 0.01, h: 240 },
    secondaryText: { l: 0.74, c: 0.02, h: 240 },
    accent: { l: 0.72, c: 0.17, h: 205 },
    secondaryAccent: { l: 0.7, c: 0.14, h: 155 },
  };
  const sem = p.color?.semantic;

  const typography = {
    displayFamily: Array.isArray(p.typography?.displayFamily) && p.typography.displayFamily.length
      ? p.typography.displayFamily.map(String)
      : fallback?.typography?.displayFamily || ['Pretendard', 'sans-serif'],
    bodyFamily: Array.isArray(p.typography?.bodyFamily) && p.typography.bodyFamily.length
      ? p.typography.bodyFamily.map(String)
      : fallback?.typography?.bodyFamily || ['Pretendard', 'Malgun Gothic', 'sans-serif'],
    monoFamily: Array.isArray(p.typography?.monoFamily) && p.typography.monoFamily.length
      ? p.typography.monoFamily.map(String)
      : fallback?.typography?.monoFamily || ['JetBrains Mono', 'Consolas', 'monospace'],
    scale: Number.isFinite(Number(p.typography?.scale))
      ? Math.max(0.85, Math.min(1.25, Number(p.typography.scale)))
      : fallback?.typography?.scale ?? 1.0,
    headingWeight: Number.isFinite(Number(p.typography?.headingWeight))
      ? Math.max(500, Math.min(900, Math.round(Number(p.typography.headingWeight) / 100) * 100))
      : fallback?.typography?.headingWeight ?? 700,
    summaryLabel: String(p.typography?.summaryLabel || fallback?.typography?.summaryLabel || '커스텀 서체 조합'),
  };

  const shape = {
    containerStyle: VALID_CONTAINERS.has(p.shape?.containerStyle)
      ? p.shape.containerStyle
      : fallback?.shape?.containerStyle || 'beveled',
    silhouette: VALID_SILHOUETTES.has(p.shape?.silhouette)
      ? p.shape.silhouette
      : fallback?.shape?.silhouette || 'rounded',
    corners: Number.isFinite(Number(p.shape?.corners))
      ? Math.max(0, Math.min(28, Math.round(Number(p.shape.corners))))
      : fallback?.shape?.corners ?? 8,
    strokeWidth: Number.isFinite(Number(p.shape?.strokeWidth))
      ? Math.max(0.5, Math.min(4, Number(p.shape.strokeWidth)))
      : fallback?.shape?.strokeWidth ?? 1.5,
    innerStrokeStyle: VALID_INNER.has(p.shape?.innerStrokeStyle)
      ? p.shape.innerStrokeStyle
      : fallback?.shape?.innerStrokeStyle || 'none',
    ornamentKind: VALID_ORNAMENTS.has(p.shape?.ornamentKind)
      ? p.shape.ornamentKind
      : fallback?.shape?.ornamentKind || 'none',
    dividerStyle: VALID_DIVIDERS.has(p.shape?.dividerStyle)
      ? p.shape.dividerStyle
      : DIVIDER_SYNONYMS[p.shape?.dividerStyle] || fallback?.shape?.dividerStyle || 'line',
    bottomLipDepth: Number.isFinite(Number(p.shape?.bottomLipDepth))
      ? Math.max(0, Math.min(10, Math.round(Number(p.shape.bottomLipDepth))))
      : fallback?.shape?.bottomLipDepth ?? 2,
    summaryLabel: String(p.shape?.summaryLabel || fallback?.shape?.summaryLabel || '컨테이너 형태'),
  };

  const surface = {
    patternKind: VALID_PATTERNS.has(p.surface?.patternKind)
      ? p.surface.patternKind
      : fallback?.surface?.patternKind || 'none',
    patternOpacity: Number.isFinite(Number(p.surface?.patternOpacity))
      ? Math.max(0, Math.min(0.25, Number(p.surface.patternOpacity)))
      : fallback?.surface?.patternOpacity ?? 0.08,
    glassBlurPx: Number.isFinite(Number(p.surface?.glassBlurPx))
      ? Math.max(0, Math.min(24, Math.round(Number(p.surface.glassBlurPx))))
      : fallback?.surface?.glassBlurPx ?? 0,
    sheenIntensity: Number.isFinite(Number(p.surface?.sheenIntensity))
      ? Math.max(0, Math.min(0.6, Number(p.surface.sheenIntensity)))
      : fallback?.surface?.sheenIntensity ?? 0.2,
    depth: Number.isFinite(Number(p.surface?.depth))
      ? Math.max(0, Math.min(1, Number(p.surface.depth)))
      : fallback?.surface?.depth ?? 0.35,
    shadowOpacity: Number.isFinite(Number(p.surface?.shadowOpacity))
      ? Math.max(0, Math.min(0.9, Number(p.surface.shadowOpacity)))
      : fallback?.surface?.shadowOpacity ?? 0.35,
    summaryLabel: String(p.surface?.summaryLabel || fallback?.surface?.summaryLabel || '표면 · 깊이'),
  };

  const density = ['compact', 'balanced', 'airy'].includes(p.spacing?.density)
    ? p.spacing.density
    : fallback?.spacing?.density || 'balanced';
  const spacing = {
    density,
    spacingScale: Number.isFinite(Number(p.spacing?.spacingScale))
      ? Math.max(0.75, Math.min(1.3, Number(p.spacing.spacingScale)))
      : fallback?.spacing?.spacingScale ?? (density === 'compact' ? 0.86 : density === 'airy' ? 1.16 : 1.0),
    summaryLabel: String(p.spacing?.summaryLabel || fallback?.spacing?.summaryLabel || '간격 리듬'),
  };

  const color = {
    palette: {
      canvas: normalizeOklch(pal.canvas, fbPal.canvas),
      panel: normalizeOklch(pal.panel, fbPal.panel),
      card: normalizeOklch(pal.card, fbPal.card),
      border: normalizeOklch(pal.border, fbPal.border),
      text: normalizeOklch(pal.text, fbPal.text),
      secondaryText: normalizeOklch(pal.secondaryText, fbPal.secondaryText),
      accent: normalizeOklch(pal.accent, fbPal.accent),
      secondaryAccent: normalizeOklch(pal.secondaryAccent, fbPal.secondaryAccent),
    },
    ...(sem && typeof sem === 'object'
      ? {
          semantic: {
            ...(sem.positive ? { positive: normalizeOklch(sem.positive, { l: 0.72, c: 0.17, h: 148 }) } : {}),
            ...(sem.warning ? { warning: normalizeOklch(sem.warning, { l: 0.78, c: 0.17, h: 78 }) } : {}),
            ...(sem.danger ? { danger: normalizeOklch(sem.danger, { l: 0.64, c: 0.21, h: 25 }) } : {}),
          },
        }
      : {}),
    summaryLabel: String(p.color?.summaryLabel || fallback?.color?.summaryLabel || '팔레트'),
  };

  return { color, typography, shape, surface, spacing };
}

function normalizeSingleDraft(raw, slotIndex) {
  const letters = ['A', 'B', 'C', 'D'];
  const letter = letters[slotIndex] || String(slotIndex + 1);
  const titleStr = String(raw.title || `${letter}. 시안 ${slotIndex + 1}`);
  const prefixedTitle = /^[A-Z]\./.test(titleStr) ? titleStr : `${letter}. ${titleStr}`;
  const previewHtml = sanitizeDraftHtml(raw.previewHtml);
  const previewCss = sanitizeDraftCss(raw.previewCss);
  const fontImports = sanitizeFontImports(raw.fontImports);

  return {
    id: raw.id,
    title: prefixedTitle,
    branchTag: String(raw.branchTag || 'AI 해석 분기'),
    rationale: String(raw.rationale || 'AI가 컨셉과 레퍼런스를 분석해 도출한 시안입니다.'),
    borrowedTraits: Array.isArray(raw.borrowedTraits)
      ? raw.borrowedTraits.slice(0, 4).map(String)
      : ['AI 컨셉 해석'],
    source: 'ai-cli',
    pillars: normalizeDraftPillars(raw.pillars),
    ...(previewHtml ? { previewHtml } : {}),
    ...(previewCss ? { previewCss } : {}),
    ...(fontImports ? { fontImports } : {}),
    ...(raw.tokenOverrides && typeof raw.tokenOverrides === 'object'
      ? { tokenOverrides: raw.tokenOverrides }
      : {}),
  };
}

/** Turns a CLI answer into the ScreenSpec the Studio stores */
function buildScreenResult({ parsed, payload, task, cliId, cliLabel, durationMs, warnings = [], newTokens, rawValueCount }) {
  const rawScreen =
    parsed.screen ||
    (parsed.customHtml || (parsed.id && (parsed.root || parsed.acts)) ? parsed : null);
  const customHtml = sanitizeScreenHtml(rawScreen?.customHtml);
  const customCss = sanitizeScreenCss(rawScreen?.customCss);
  const customJs = sanitizeScreenJs(rawScreen?.customJs);
  const fontImports = sanitizeFontImports(
    rawScreen?.fontImports || payload?.existingScreen?.fontImports || payload?.conceptStyleReference?.fontImports
  );
  const screenId = payload?.screenPlan?.id || rawScreen?.id;
  // What the AI did not return is what it did not change
  const existing = payload?.existingScreen;
  const acts = rawScreen?.acts?.length > 0 ? rawScreen.acts : existing?.acts;
  const behavior = rawScreen?.behavior ?? existing?.behavior;
  const fixtures = { ...existing?.fixtures, ...rawScreen?.fixtures };
  const fallbackRoot = {
    id: `${screenId || 'screen'}-root`,
    kind: 'SafeZone',
    layout: { anchor: 'stretch' },
    children: [],
  };
  const rootNode = rawScreen?.root || rawScreen?.acts?.[0]?.root || (customHtml ? existing?.root || fallbackRoot : null);
  if (!rawScreen || typeof screenId !== 'string' || (!customHtml && !rootNode)) {
    return {
      ok: false,
      error: `${cliId} CLI가 유효한 화면 목업 데이터를 반환하지 않았습니다.`,
      cliId,
      durationMs,
    };
  }
  const screen = {
    id: screenId,
    name: rawScreen.name || existing?.name || payload?.screenPlan?.name || screenId,
    category: rawScreen.category || existing?.category || payload?.screenPlan?.category || 'custom',
    layer: rawScreen.layer || existing?.layer || payload?.screenPlan?.layer || 'menu',
    description: rawScreen.description || existing?.description || `${rawScreen.name || screenId} 화면 목업`,
    defaultBackdrop: rawScreen.defaultBackdrop || existing?.defaultBackdrop || 'neutral',
    root: rootNode,
    ...(customHtml ? { customHtml } : {}),
    ...(customCss ? { customCss } : {}),
    ...(customJs ? { customJs } : {}),
    ...(fontImports ? { fontImports } : {}),
    acts:
      Array.isArray(acts) && acts.length > 0
        ? acts.map((a, idx) => ({
            id: a.id || (idx === 0 ? 'default' : `act-${idx + 1}`),
            label: a.label || (idx === 0 ? '기본 상태' : `상태 ${idx + 1}`),
            description: a.description || a.label || '화면 상태',
            ...(a.overrideNodes ? { overrideNodes: a.overrideNodes } : {}),
            ...(a.recipes ? { recipes: a.recipes } : {}),
          }))
        : [{ id: 'default', label: '기본 상태', description: '기본 화면 상태' }],
    fixtures: {
      standard: fixtures.standard ?? {},
      empty: fixtures.empty ?? {},
      maxOverflow: fixtures.maxOverflow ?? {},
      longText: fixtures.longText ?? {},
      cjk: fixtures.cjk ?? {},
    },
    ...(behavior ? { behavior } : {}),
  };
  return {
    ok: true,
    task,
    cliId,
    durationMs,
    summary: String(parsed.summary || `${cliLabel}가 화면 목업을 업데이트했습니다.`),
    screen,
    ...(newTokens ? { newTokens } : {}),
    ...(rawValueCount === undefined ? {} : { rawValueCount }),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

async function runAiCliTask({ cliId, task, workspaceDir, payload, onProgress = null, jobId = null }) {
  const clis = detectLocalClis();
  const chosen = clis.find((c) => c.id === cliId && c.available);
  if (!chosen) {
    return {
      ok: false,
      error: `'${cliId}' CLI를 찾을 수 없습니다. 설치 및 로그인 상태를 확인하거나 다른 연결 방식을 선택해 주세요.`,
    };
  }

  const reportProgress = (label, extra = {}) => {
    if (typeof onProgress !== 'function') return;
    const isWaiting = cliId === CHAT_CLI.id && chatAgent.isWaiting(jobId);
    try {
      onProgress({ task, cliId, jobId, label: isWaiting ? WAITING_LABEL : label, ...extra });
    } catch {
      // Ignore progress callback error
    }
  };

  const workRoot = cliId === CHAT_CLI.id ? chatWorkRoot(workspaceDir) : undefined;
  const imagePaths = [];
  const resolvedImageRefs = [];
  if (task === 'drafts' && Array.isArray(payload?.references)) {
    for (const ref of payload.references) {
      if (ref?.workspacePath) {
        const abs = resolve(workspaceDir, ref.workspacePath);
        if (existsSync(abs)) {
          imagePaths.push(abs);
          resolvedImageRefs.push({
            absPath: abs,
            name: String(ref.name || basename(abs)),
            intent: ref.intent || 'all',
            note: ref.note || '',
          });
        }
      }
    }
  }

  // Stage 01 3-Stage High-Fidelity Pipeline:
  // Step 1: Extract UiStyleContract (pure UI chrome grammar + anti-patterns + UI crop boxes)
  // Step 2: Generate 4 parallel drafts as files, each in its own folder, using cropped UI refs
  // Step 3: Render-and-Compare (capture 640x400 PNGs in the host's browser -> 1-pass VLM critic polish of the same files)
  if (task === 'drafts') {
    const startAllMs = Date.now();
    const jobTempDir = mkdtempSync(join(workRoot ?? tmpdir(), 'gdt-drafts-job-'));
    const isCanceled = () => Boolean(jobId && canceledJobIds.has(jobId));

    try {
      // ── Step 1 (1/3단계): UI 조형 문법 계약서 추출 + UI 크롬 크롭 ──
      let styleContract = payload?.styleContract ? normalizeStyleContract(payload.styleContract) : null;
      const step1Heartbeat = setInterval(() => {
        reportProgress(
          `${chosen.label}가 UI 조형 문법을 분석 중... (1/3단계 · ${formatElapsedKo(Date.now() - startAllMs)})`
        );
      }, 5000);
      reportProgress(`${chosen.label}가 UI 조형 문법을 분석 중... (1/3단계)`);
      let step1Res;
      try {
        const step1Prompt = buildStyleContractPrompt(payload, workspaceDir, cliId, resolvedImageRefs);
        step1Res = await spawnCliCommand(
          cliId,
          chosen.commandPath,
          step1Prompt,
          workspaceDir,
          imagePaths,
          240000,
          null,
          null,
          jobId
        );
      } finally {
        clearInterval(step1Heartbeat);
      }

      if (step1Res?.canceled || isCanceled()) {
        return {
          ok: false,
          canceled: true,
          error: '사용자가 AI 작업을 취소했습니다.',
          cliId,
          durationMs: Date.now() - startAllMs,
        };
      }

      if (step1Res?.ok) {
        const parsedContract = extractJsonObject(step1Res.rawText);
        const normalizedContract = normalizeStyleContract(parsedContract);
        if (normalizedContract) {
          styleContract = normalizedContract;
        }
      }

      // Crop pure UI chrome regions from full screenshots when the host can cut images
      let croppedRefs = [];
      if (
        imagePaths.length > 0 &&
        Array.isArray(styleContract?.uiRegions) &&
        styleContract.uiRegions.length > 0 &&
        typeof visualHelpers.cropReferenceRegions === 'function'
      ) {
        try {
          croppedRefs = await visualHelpers.cropReferenceRegions(
            imagePaths,
            styleContract.uiRegions,
            join(jobTempDir, 'crops')
          );
        } catch {
          croppedRefs = [];
        }
      }

      const visualRefs =
        Array.isArray(croppedRefs) && croppedRefs.length > 0
          ? croppedRefs.map((c) => ({ path: c.path, label: c.label }))
          : resolvedImageRefs.map((r) => ({ path: r.absPath, label: r.name }));

      if (isCanceled()) {
        return {
          ok: false,
          canceled: true,
          error: '사용자가 AI 작업을 취소했습니다.',
          cliId,
          durationMs: Date.now() - startAllMs,
        };
      }

      // ── Step 2, 3 (2/3, 3/3단계): 시안 4종 병렬 생성, 렌더링, 같은 파일에서 1회 시각 교정 ──
      let progress = null;
      const showProgress = () => {
        if (!progress) return;
        const elapsed = formatElapsedKo(Date.now() - startAllMs);
        reportProgress(`${chosen.label}가 ${progress.label} (${progress.step} · ${elapsed})`);
      };
      const heartbeat = setInterval(showProgress, 5000);
      let outcome;
      try {
        outcome = await runDraftWorkspaceTask({
          workRoot,
          payload,
          styleContract,
          visualRefs,
          normalizeDraft: normalizeSingleDraft,
          captureSpecimen: visualHelpers.captureSpecimenPng,
          report: (label, step) => {
            progress = { label, step };
            showProgress();
          },
          isCanceled,
          runAgent: ({ prompt, cwd, imagePaths: agentImages, stage }) =>
            spawnCliCommand(
              cliId,
              chosen.commandPath,
              prompt,
              workspaceDir,
              agentImages,
              600000,
              null,
              null,
              jobId,
              cwd,
              stage
            ),
        });
      } finally {
        clearInterval(heartbeat);
      }

      const durationMs = Date.now() - startAllMs;
      if (!outcome.ok) {
        const error = outcome.canceled ? outcome.error : `${cliId} CLI 시안 생성에 실패했습니다: ${outcome.error}`;
        return { ok: false, canceled: Boolean(outcome.canceled), error, cliId, durationMs };
      }
      return { ...outcome, task, cliId, durationMs, ...(styleContract ? { styleContract } : {}) };
    } finally {
      if (jobId) canceledJobIds.delete(jobId);
      try {
        rmSync(jobTempDir, { recursive: true, force: true });
      } catch {
        // Ignore temp dir cleanup error
      }
    }
  }

  if (task === 'sounds') {
    const startedAt = Date.now();
    const outcome = await runSoundWorkspaceTask({
      workspaceDir,
      workRoot,
      payload,
      previewDesign: (project) => mockups().previewAuthoredDesign(project),
      captureScreen: visualHelpers.captureScreen,
      captureSpecimen: visualHelpers.captureSpecimenPng,
      report: reportProgress,
      isCanceled: () => Boolean(jobId && canceledJobIds.has(jobId)),
      runAgent: ({ prompt, cwd, imagePaths: agentImages, stage }) => {
        const label = `${chosen.label}가 ${stage === 'review' ? '소리를 다듬는 중...' : '부품의 소리를 만드는 중...'}`;
        const onAgentProgress = (p) => reportProgress(`${label}${p?.detail ? ` (${p.detail})` : ''}`);
        return spawnCliCommand(cliId, chosen.commandPath, prompt, workspaceDir, agentImages, 600000, null, onAgentProgress, jobId, cwd, stage);
      },
    });
    return { ...outcome, task, cliId, durationMs: Date.now() - startedAt };
  }

  const isScreenTask = task === 'screen-mockup' || task === 'apply-feedback';
  if (!isScreenTask && task !== 'materialize') return { ok: false, error: `알 수 없는 AI 작업: ${task}` };
  const screenName = payload?.screenPlan?.name || payload?.screenPlan?.id || '화면';
  if (isScreenTask) {
    const actionLabel = task === 'screen-mockup' ? '생성 중...' : '피드백 반영 중...';
    reportProgress(`${chosen.label}가 '${screenName}' ${actionLabel}`);
  } else {
    reportProgress(`${chosen.label}가 디자인 토큰을 구체화 중...`);
  }
  if (task === 'materialize' && payload?.sources?.[0]?.previewHtml) {
    const startedAt = Date.now();
    const { findRawValues } = mockups();
    const outcome = await runDesignWorkspaceTask({
      workspaceDir,
      workRoot,
      payload,
      previewDesign: (project) => mockups().previewAuthoredDesign(project),
      readScreens,
      hexToOklch: hexStringToOklch,
      findRawValues,
      captureScreen: visualHelpers.captureScreen,
      captureSpecimen: visualHelpers.captureSpecimenPng,
      report: reportProgress,
      isCanceled: () => Boolean(jobId && canceledJobIds.has(jobId)),
      runAgent: ({ prompt, cwd, imagePaths: agentImages, stage }) =>
        spawnCliCommand(
          cliId,
          chosen.commandPath,
          prompt,
          workspaceDir,
          agentImages,
          600000,
          null,
          (p) => {
            const action = stage === 'review' ? '토큰과 부품을 다듬는 중...' : '시안으로 토큰과 부품을 만드는 중...';
            reportProgress(`${chosen.label}가 ${action}${p?.detail ? ` (${p.detail})` : ''}`);
          },
          jobId,
          cwd,
          stage
        ),
    });
    if (outcome.ok && !findRawValues) outcome.warnings.push(MISSING_CHECKER_WARNING);
    return { ...outcome, task, cliId, durationMs: Date.now() - startedAt };
  }

  if (isScreenTask) {
    const startedAt = Date.now();
    const { findRawValues } = mockups();
    const outcome = await runScreenWorkspaceTask({
      workspaceDir,
      workRoot,
      payload,
      readScreens,
      previewDesign: (project) => mockups().previewAuthoredDesign(project),
      hexToOklch: hexStringToOklch,
      findRawValues,
      captureScreen: visualHelpers.captureScreen,
      captureSpecimen: visualHelpers.captureSpecimenPng,
      cleanSources: ({ html, css, js }) => ({
        html: sanitizeScreenHtml(html) ?? '',
        css: sanitizeScreenCss(css) ?? '',
        js: sanitizeScreenJs(js) ?? '',
      }),
      report: (label) => reportProgress(`'${screenName}' ${label}`),
      isCanceled: () => Boolean(jobId && canceledJobIds.has(jobId)),
      runAgent: ({ prompt, cwd, imagePaths: agentImages, stage }) =>
        spawnCliCommand(
          cliId,
          chosen.commandPath,
          prompt,
          workspaceDir,
          agentImages,
          600000,
          null,
          (p) => {
            const action = stage === 'review' ? '다듬는 중...' : task === 'screen-mockup' ? '생성 중...' : '피드백 반영 중...';
            reportProgress(`${chosen.label}가 '${screenName}' ${action}${p?.detail ? ` (${p.detail})` : ''}`);
          },
          jobId,
          cwd,
          stage
        ),
    });
    const durationMs = Date.now() - startedAt;
    if (!outcome.ok) {
      return { ok: false, canceled: Boolean(outcome.canceled), error: outcome.error, cliId, durationMs };
    }
    if (!findRawValues) outcome.warnings.push(MISSING_CHECKER_WARNING);
    return buildScreenResult({
      parsed: outcome.parsed,
      payload,
      task,
      cliId,
      cliLabel: chosen.label,
      durationMs,
      warnings: outcome.warnings,
      newTokens: outcome.newTokens,
      rawValueCount: outcome.rawValueCount,
    });
  }

  // A draft from before drafts had HTML leaves nothing to put in a folder, so its tokens are made in one turn.
  // Pass null for reasoning effort so Codex/Claude run at their full native model capability.
  const res = await spawnCliCommand(
    cliId,
    chosen.commandPath,
    buildMaterializePrompt(payload),
    workspaceDir,
    imagePaths,
    240000,
    null,
    (p) => reportProgress(`${chosen.label}가 디자인 토큰을 구체화 중...${p?.detail ? ` (${p.detail})` : ''}`),
    jobId
  );
  if (!res.ok) {
    return {
      ok: false,
      canceled: Boolean(res.canceled),
      error: res.error,
      cliId,
      durationMs: res.durationMs,
    };
  }

  const parsed = extractJsonObject(res.rawText);
  if (!parsed) {
    const preview = String(res.rawText || '').trim().replace(/\s+/g, ' ').slice(0, 180);
    return {
      ok: false,
      error: preview
        ? `${cliId} CLI가 기대한 형식 대신 다음 메시지를 반환했습니다: ${preview}`
        : `${cliId} CLI 응답에서 유효한 토큰 데이터를 추출하지 못했습니다.`,
      rawPreview: String(res.rawText || '').slice(0, 400),
      cliId,
      durationMs: res.durationMs,
    };
  }

  const refinedPillars = normalizeDraftPillars(parsed.pillars, payload?.mixedPillars);
  const rawOverrides =
    parsed.tokenOverrides && typeof parsed.tokenOverrides === 'object' ? parsed.tokenOverrides : {};
  const tokenOverrides = {};
  const clampNum = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  };
  for (const [key, val] of Object.entries(rawOverrides)) {
    if (key.startsWith('color.') && typeof val === 'string') {
      const converted = hexStringToOklch(val);
      if (converted) tokenOverrides[key] = converted;
    } else if (key.startsWith('elevation.') && val && typeof val === 'object') {
      tokenOverrides[key] = {
        offsetY: Math.round(clampNum(val.offsetY, 0, 40, 6)),
        blurPx: Math.round(clampNum(val.blurPx, 0, 64, 16)),
        spreadPx: Math.round(clampNum(val.spreadPx, -12, 12, 0)),
        opacity: Number(clampNum(val.opacity, 0, 0.95, 0.34).toFixed(2)),
        hardEdge: Boolean(val.hardEdge),
      };
    } else if (key.startsWith('scrim.') && val && typeof val === 'object') {
      tokenOverrides[key] = {
        dimOpacity: Number(clampNum(val.dimOpacity, 0, 0.92, 0.56).toFixed(2)),
        blurPx: Math.round(clampNum(val.blurPx, 0, 28, 6)),
      };
    } else if (key.startsWith('interaction.') && val && typeof val === 'object') {
      tokenOverrides[key] = {
        lightnessDelta: Number(clampNum(val.lightnessDelta, -0.2, 0.2, 0.05).toFixed(2)),
        scale: Number(clampNum(val.scale, 0.88, 1.12, 1.0).toFixed(3)),
        offsetYPx: Number(clampNum(val.offsetYPx, -6, 6, 0).toFixed(1)),
        borderBoost: Number(clampNum(val.borderBoost, 0, 1, 0.3).toFixed(2)),
        ringWidthPx: Number(clampNum(val.ringWidthPx, 0, 5, 0).toFixed(1)),
        ringOffsetPx: Number(clampNum(val.ringOffsetPx, 0, 6, 0).toFixed(1)),
        glowIntensity: Number(clampNum(val.glowIntensity, 0, 1, 0.15).toFixed(2)),
        opacity: Number(clampNum(val.opacity, 0.15, 1, 1).toFixed(2)),
        saturationScale: Number(clampNum(val.saturationScale, 0, 1.4, 1).toFixed(2)),
      };
    } else if ((key.startsWith('motion.in.') || key.startsWith('motion.out.')) && val && typeof val === 'object') {
      const ez = Array.isArray(val.easing) && val.easing.length === 4
        ? [
            Number(clampNum(val.easing[0], 0, 1, 0.2).toFixed(2)),
            Number(clampNum(val.easing[1], -0.4, 1.6, 0.9).toFixed(2)),
            Number(clampNum(val.easing[2], 0, 1, 0.24).toFixed(2)),
            Number(clampNum(val.easing[3], -0.4, 1.6, 1.0).toFixed(2)),
          ]
        : [0.18, 0.9, 0.24, 1.0];
      tokenOverrides[key] = {
        durationMs: Math.round(clampNum(val.durationMs, 40, 800, 200)),
        easing: ez,
        offsetYPx: Math.round(clampNum(val.offsetYPx, -32, 32, 10)),
        scaleFrom: Number(clampNum(val.scaleFrom, 0.75, 1.15, 0.96).toFixed(2)),
        staggerMs: Math.round(clampNum(val.staggerMs, 0, 120, 0)),
      };
    } else if (key.startsWith('motion.loop.') && val && typeof val === 'object') {
      const validWf = ['sine', 'pulse', 'sweep', 'stepped'].includes(val.waveform) ? val.waveform : 'sine';
      const validFb = ['static', 'opacityOnly', 'borderOnly'].includes(val.reducedMotionFallback)
        ? val.reducedMotionFallback
        : 'static';
      tokenOverrides[key] = {
        periodMs: Math.round(clampNum(val.periodMs, 400, 6000, 1800)),
        restIntervalMs: Math.round(clampNum(val.restIntervalMs, 0, 5000, 0)),
        amplitude: Number(clampNum(val.amplitude, 0.05, 1, 0.4).toFixed(2)),
        waveform: validWf,
        phaseOffsetMs: Math.round(clampNum(val.phaseOffsetMs, 0, 1200, 0)),
        reducedMotionFallback: validFb,
      };
    } else {
      tokenOverrides[key] = val;
    }
  }
  return {
    ok: true,
    task,
    cliId,
    durationMs: res.durationMs,
    summary: String(parsed.summary || `${chosen.label}가 시각·UX 디자인 토큰을 구체화했습니다.`),
    pillars: refinedPillars,
    tokenOverrides,
  };
}

const aiJobs = new Map();
/** Only an open page applies a result, and its user may come back to it much later */
const JOB_RETENTION_MS = 12 * 60 * 60 * 1000;

function pruneExpiredJobs() {
  const now = Date.now();
  for (const [id, job] of aiJobs.entries()) {
    if (job.status !== 'running' && job.finishedAt && now - job.finishedAt > JOB_RETENTION_MS) {
      aiJobs.delete(id);
    }
  }
}

function startAiCliJob({ cliId, task, workspaceDir, payload, onProgress = null, onComplete = null }) {
  pruneExpiredJobs();
  const jobId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = Date.now();
  const job = {
    jobId,
    cliId,
    task,
    status: 'running',
    startedAt: now,
    updatedAt: now,
    finishedAt: null,
    progress: { task, cliId, jobId, label: 'AI 작업 시작 중...' },
    result: null,
  };
  aiJobs.set(jobId, job);

  void runAiCliTask({
    cliId,
    task,
    workspaceDir,
    payload,
    jobId,
    onProgress: (info) => {
      job.updatedAt = Date.now();
      job.progress = { ...info, jobId };
      if (typeof onProgress === 'function') {
        try {
          onProgress({ ...info, jobId });
        } catch {
          // Ignore progress listener error
        }
      }
    },
  })
    .then((result) => {
      const finishedAt = Date.now();
      job.updatedAt = finishedAt;
      job.finishedAt = finishedAt;
      job.result = result;
      job.status = result.ok ? 'completed' : result.canceled ? 'canceled' : 'failed';
      if (typeof onComplete === 'function') {
        try {
          onComplete({ jobId, status: job.status, result });
        } catch {
          // Ignore complete listener error
        }
      }
    })
    .catch((err) => {
      const finishedAt = Date.now();
      const result = {
        ok: false,
        cliId,
        task,
        error: err instanceof Error ? err.message : String(err),
      };
      job.updatedAt = finishedAt;
      job.finishedAt = finishedAt;
      job.result = result;
      job.status = 'failed';
      if (typeof onComplete === 'function') {
        try {
          onComplete({ jobId, status: job.status, result });
        } catch {
          // Ignore complete listener error
        }
      }
    });

  return { ok: true, jobId, status: job.status, startedAt: job.startedAt };
}

function getAiCliJob(jobId) {
  if (!jobId || !aiJobs.has(jobId)) return null;
  const job = aiJobs.get(jobId);
  return {
    ok: true,
    jobId: job.jobId,
    cliId: job.cliId,
    task: job.task,
    status: job.status,
    startedAt: job.startedAt,
    updatedAt: job.updatedAt,
    finishedAt: job.finishedAt,
    progress: job.progress,
    result: job.result,
  };
}

module.exports = {
  detectLocalClis,
  getAppConfigDir,
  syncActiveWorkspacePointer,
  resolveMcpSetup,
  runAiCliTask,
  startAiCliJob,
  getAiCliJob,
  cancelActiveAiTasks,
  setChatAgent,
  setVisualHelpers,
  buildStyleContractPrompt,
  normalizeStyleContract,
  buildScreenResult,
  sanitizeDraftCss,
};
