# Project files and screens

`gdt <command>` below is short for `node packages/cli/dist/gdt.mjs --workspace <absolute-project-folder> <command>`, and the optional stdio MCP server is `node packages/mcp/dist/portable.mjs --workspace <absolute-project-folder>`. Both paths are relative to the folder that holds this skill's `SKILL.md` in a downloaded skill, or to the repository root in a source checkout.

## What is source and what is output

| Path | Role |
|---|---|
| `screens/<id>.html` | **The screen.** The only source of a screen, edited by every tool |
| `gdt.project.json` | Style, tokens and the screen plan |
| `ui-feedback.json` | Review comments and their status |
| `gdt-workspace/` | Assets, compounds, recipes, concept drafts, history. `.work/` in it holds work in progress and `.studio-server.json` the running page; neither needs backing up |
| `mockups/share/` | Copies made by `share`. Older versions also wrote review pages to `mockups/`; they are no longer used and can be deleted |

Move or back up the first four together.

## The screen file

`screens/<id>.html` opens with a double click. Its blocks:

| Block | Content | Edit? |
|---|---|---|
| `<script type="application/json" id="gdt-screen">` | id, name, category, layer, description, acts, `behavior` contract, `fontImports` | yes |
| `<style id="gdt-tokens">` | Token variables and the shared parts' CSS, generated from `gdt.project.json` | **no**, refreshed when tokens change |
| `<style id="gdt-screen-css">` | The screen's CSS | yes |
| `<div id="gdt-stage-root">` | The 1600x900 markup | yes |
| `<script id="gdt-runtime">` | Generated helper: fit to window, navigation, acts | **no** |
| `<script id="gdt-screen-js">` | The screen's JS | yes |

- To change a colour, font or duration everywhere, change the token (`set-token`, `tweak`), then run `html`. Do not edit `gdt-tokens`.
- `authoredDesign.parts.css` of `gdt.project.json` is part of `gdt-tokens` in every screen, so a screen can use its classes directly. The markup and states of the parts are in `authoredDesign.parts.html`, their behaviour in `parts.js`. Rules copied into a screen's own CSS no longer follow when the part changes.
- A plain hand-written page with ordinary `<style>`, `<script>` and `<body>` is accepted too. `gdt html` rewrites it into this layout and keeps the original in `gdt-workspace/screen-history/imported/`. Put everything in the one file: external scripts and stylesheets are not carried over.
- `data-nav-target="<screen-id>"` opens `./<screen-id>.html`. `data-act-trigger="<act-id>"` switches act, `data-act-only="<act-id>,<act-id>"` shows an element only in those acts, `data-act-hide` hides it in them, and scripts can listen for the `gdt:act-change` window event (`detail.actId`).
- Images, video and sound: put the file in `gdt-workspace/assets/`, run `gdt assets`, then write `../gdt-workspace/assets/<file>`, which also works when the page is opened directly. `asset://<id>` is accepted too, but a browser cannot open it: it shows on the page and in shared files, and becomes the relative path only when GDT saves the whole screen.
- Web fonts: add a `<link rel="stylesheet">` to Google Fonts or jsDelivr in the head. They need a network connection; a local fallback in the font stack is used without one.

## Three equal ways to edit

The page, a CLI agent and a chat app all edit the same file, and a project can move between them at any time.

1. **On the page or in the desktop program**: the user edits, comments and compares; the AI in the conversation or an installed AI CLI does the work.
2. **Agent with folder access** (CLI or chat app): edit `screens/<id>.html` in place, then run `gdt html`.
3. **Chat app without folder access**: the user attaches `screens/<id>.html`, plus a finished screen so the look matches. Return the **whole file** under the same name with the generated blocks untouched, and the user saves it back to `screens/`. Say that it has not been checked until `gdt html` or the page has read it.

If the file changed after the page loaded it, the page's later save is not applied. It is kept in `gdt-workspace/screen-conflicts/`: merge what is needed into `screens/<id>.html` by hand. A file you write directly has no such check, so read the current file right before editing, and have a chat user confirm nobody changed it before saving a returned file over it.

## Commands for files

The flow in `SKILL.md` runs through the page. These work on files alone.

- `init "Game title"` starts a fresh folder.
- `scaffold --json` prints the screen plan. `scaffold --screens title-screen,inventory` replaces the **entire** plan, so include the IDs to keep. IDs are lowercase ASCII slugs, from the catalog (`list screen-catalog`) or your own. Dropping a screen from the plan leaves its file intact.
- `screen <id>` creates a starter file for a planned screen, or prints the path and check result of an existing one.
- `set-token <path> '<value>'` changes a token and refreshes every screen. `list tokens` prints the paths.
- `assets` registers the files in `gdt-workspace/assets/`.
- `html` refreshes the tokens in every screen and checks them. `checks` in its output lists what is wrong; the command exits with code 1 while a screen has an error or cannot be read. It writes no other page. The MCP tool `refresh_screens` does the same.
- `share <id>` writes one file with its assets inlined to `mockups/share/<id>.html`. Links to other screens are switched off. It is a copy for viewing; keep editing the file in `screens/`.
- `feedback prompt` prints open comments; `feedback review --id <id> --summary "..."` hands a fix back to the user.
- `validate`, `audit` and `handoff` finish the project. `handoff --copy-assets` also copies the used asset files; check their licences first.

## The MCP server

Its tools `studio_flow`, `list_work_files`, `read_work_file` and `write_work_file` cover the whole flow without a shell or file access. The file tools reach only the folder of the work in hand, named by its id in `work` while there are several pieces: a relative path inside it, text or pictures to read, text to write. `offset` and `length` read a long text in parts and `append` writes one in parts. When the pictures of a piece of work are too large for one reply, the reply names the rest for `read_work_file`. The other tools work on the project files.

The user registers the server in the chat app with the command `node` and the arguments `<path>/portable.mjs`, `--workspace`, `<absolute project folder>`. The copy inside the desktop program has the project tools only; there the program itself runs the flow.

## Older projects

`gdt-workspace/screens/<id>.json` is the former format. It is still read, and `gdt html` converts it to `screens/<id>.html` and keeps the original in `gdt-workspace/screen-history/legacy/`. Screens built only from a node tree have no HTML of their own and stay JSON. When both files exist, the HTML is used and the JSON is ignored with a warning. Do not write new screens as JSON. An agent that has MCP but no file access can send a full `ScreenSpec` to `upsert_custom_artifact` with `kind: "screen"`; a screen with `customHtml` is saved as `screens/<id>.html`.

## When scripts cannot run

Write `screens/<id>.html` by hand with the project's token variables and a behavior contract, and say that validation has not been run.
