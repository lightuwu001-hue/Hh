import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const studioDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(studioDir, '..');
const workspaceRoot = resolve(process.env.GDT_WORKSPACE_DIR || repoRoot);
const require = createRequire(import.meta.url);
const { resolveMcpSetup } = require('./electron/ai-bridge.cjs') as {
  resolveMcpSetup: (workspaceDir: string, appRoot: string) => unknown;
};
const { createStudioServer } = require('./electron/studio-server.cjs') as {
  createStudioServer: (options: {
    host: 'desktop' | 'browser' | 'dev';
    getWorkspaceDir: () => string;
    distDir: string | null;
    getMcpSetup: () => unknown;
  }) => {
    handle: (req: IncomingMessage, res: ServerResponse) => boolean;
    openWorkspace: (dir: string) => void;
    close: () => void;
  };
};

function gdtLocalWorkspacePlugin(): Plugin {
  return {
    name: 'gdt-local-workspace-sync',
    configureServer(server) {
      const studio = createStudioServer({
        host: 'dev',
        getWorkspaceDir: () => workspaceRoot,
        // Vite serves the page itself
        distDir: null,
        getMcpSetup: () => resolveMcpSetup(workspaceRoot, repoRoot),
      });
      studio.openWorkspace(workspaceRoot);
      server.httpServer?.once('close', () => studio.close());
      server.middlewares.use((req, res, next) => {
        if (!studio.handle(req, res)) next();
      });
    },
  };
}

export default defineConfig({
  root: studioDir,
  base: './',
  plugins: [gdtLocalWorkspacePlugin()],
  resolve: {
    alias: {
      '@gdt/schema': resolve(repoRoot, 'packages/schema/src/index.ts'),
      '@gdt/core': resolve(repoRoot, 'packages/core/src/index.ts'),
      '@gdt/director': resolve(repoRoot, 'packages/director/src/index.ts'),
      '@gdt/renderer-web': resolve(repoRoot, 'packages/renderer-web/src/index.ts'),
      '@gdt/handoff': resolve(repoRoot, 'packages/handoff/src/index.ts'),
    },
  },
  server: {
    port: 5177,
    strictPort: false,
  },
  build: {
    outDir: resolve(studioDir, 'dist'),
    emptyOutDir: true,
  },
});
