/**
 * @gdt/workspace — Project files on disk, shared by the CLI, the MCP server and the Studio hosts.
 *
 * Owns: writing the handoff folder, and where a screen lives (`screens/<id>.html`), how it is read, saved and kept in step with the tokens.
 * Must not know: which tool is calling, HTTP, Electron, or how a screen is designed.
 */

export * from './screen-document.js';
export * from './screen-store.js';
export * from './screen-problems.js';
export * from './raw-value-warnings.js';
export * from './share.js';
export * from './handoff-files.js';
