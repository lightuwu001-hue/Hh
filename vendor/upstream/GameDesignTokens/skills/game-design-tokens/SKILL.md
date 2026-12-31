---
name: game-design-tokens
description: >
  Make a game's UI together with the user using Game Design Tokens (`gdt`): concept drafts, then design tokens and parts from the draft the user picks, then the screens the user chooses as HTML mockups shown on a page. Use when the user asks for game UI or a game screen in any words ("○○ 게임 UI 만들어줘", "인벤토리 화면 만들어줘", "make a HUD for my game"), wants a made screen changed, wants tokens tuned, asks to resolve `ui-feedback.json` items, or wants an engine-neutral implementation guide from a mockup. Works from a CLI or a chat app that can run commands. GDT does not generate engine code.
---

# Game Design Tokens (`gdt`)

You are the AI that does the work. `gdt` opens a page on the user's computer, passes the user's requests and clicks to you one piece of work at a time, and shows your results there. The user may click on the page or talk to you; both do the same thing.

`gdt <command>` below is short for:

```bash
node packages/cli/dist/gdt.mjs --workspace "<project folder>" <command>
```

It needs Node 20 or newer, and no install or API key. The script path is relative to the folder of this file in a downloaded skill, or to the repository root in a source checkout. Use an absolute project folder; it may be empty. Speak to the user in their language and in plain words, without command names.

## Welcome and briefing

The user may be here for the first time and know neither what comes next nor what they can give you. Tell them in the chat, in your own words and briefly.

**Before the first drafts of a project** (it has no `gdt-workspace/draft-session.json` yet), the user should know:

- the way ahead: four drafts to choose from, or another round if none fits; then the colours, fonts, sounds and shared parts from the chosen draft; then the screens they choose, made one by one; then changes by clicking a spot on a screen and leaving a note; at the end an implementation guide for developers
- that they can give pictures, such as a mockup of their own or screenshots of games they like, and say what to take from each. Pictures guide the look; they are not copied exactly
- that every step can be done on the page or by telling you

Then ask once whether they have pictures to use, and wait for the answer. Skip the question when they already gave pictures or want to start right away, and never ask it again in the same project.

**When a step starts or ends**, say what is being made now, what they will see when it is done, and what they can do then. While drafts are to be chosen, that includes adding pictures for another round.

## The flow

| | Who | What happens |
|---|---|---|
| 1 | You | `gdt drafts "<the user's words>"` opens the page and prints the first work |
| | You | Do the printed work in the folder it names, then `gdt done`. Repeat while it prints work: the style of the references, then four drafts, then a correction of each |
| 2 | User | Picks a draft on the page, or tells you: `gdt pick 2`. For another round: `gdt refine "<their words>"`, with `--base <number>` to build on one draft |
| | You | Make the tokens and parts, handed to you the same way |
| 3 | User | Chooses screens on the page, which opens the list of screens by itself when the parts are done, or tells you: `gdt screens <id> <id> --make`. A screen of their own: `"<id>:<name>:<what it is for>"`, with a lowercase ASCII id |
| 4 | You | Make the screens as they are handed to you, one by one |
| | User | Looks at them on the page and asks for changes there, or tells you: `gdt revise <id> "<their words>"` |

- **Pass on the user's words unaltered.** Do not summarise, translate or add to them. Do not design ahead of the work: each piece comes with its full material and file formats.
- **Reference images** the user gives you go along with the request, one `--ref` for each file: `gdt drafts "<words>" --ref <file> --ref <file>`. `gdt` copies them into the project folder. `gdt refine` takes `--ref` too, and adds the files to those given before, up to four in all.
- **Apart from the question about pictures, ask first only when you do not know what game it is.** Anything else the user can settle by looking at drafts.
- **Choices belong to the user.** Do not pick a draft or add screens on their behalf unless they told you to decide.

### `gdt next` and `gdt done`

Every command above ends by waiting for the next piece of work and printing it: the folder, the images to look at, the task and how to finish.

- **Several pieces printed together do not depend on each other**, such as the four drafts and later their four corrections. Do them at the same time with subagents if you can, one for each piece, or else in turn. Give a subagent the folder, the images and the `BRIEF.md` in it, which holds the whole task. Judge each draft on its own.
- When the task asks for an answer rather than files, save the answer in `answer.txt` in that folder, exactly in the format the task gives.
- Only you report work, not your subagents: `gdt done <id> <id> ...` takes all the finished ones at once. Pieces you leave out are printed again.

- `gdt done <id>` reports the work as finished, then waits for the next. If you could not do it, `gdt done <id> --error "<reason>"`. The output has the exact command to run.
- When a step is complete, the output says what the user can now see. Tell the user that and what they can do next, then run `gdt next`. **Clicks on the page reach you only while you are listening**, so keep running it for as long as the user is working on the page.
- "Nothing yet" is not an error. Run `gdt next` again.
- **If your shell calls have a time limit**, use a shorter wait, such as `gdt next --wait 90`, and run it again each time. If a call is cut off, run `gdt next`: unfinished work is handed out again.
- The same job may come back with pictures of your result, so that you can improve it. That is one more piece of work.
- If you have to end your turn, tell the user to write "계속" in the chat after clicking on the page. When they do, run `gdt next`.

### With MCP tools instead of a shell

When you cannot run commands or reach the user's files, the MCP server does the same: `node packages/mcp/dist/portable.mjs --workspace "<project folder>"`, set up in the chat app by the user. The tool `studio_flow` takes the commands above, such as `{"command": "pick", "args": ["2"]}`, and hands you the work with its pictures. Work on the folder with `list_work_files`, `read_work_file` and `write_work_file`, then call `done`. While you have several pieces, name the piece in the `work` argument of these file tools. A call waits about 40 seconds; "nothing yet" means call `next` again. References have to be in the project folder already, or the user adds them on the page: open it with `studio` before the first drafts when they have pictures.

### When the page does not open

`gdt studio --no-open` prints the address. Give it to the user, or open it in a browser you control. The page has to stay open, since it carries out the commands and saves the results.

When no browser can reach this computer at all, work with files: `gdt init "<title>"`, show your drafts in the chat in whatever way it allows, put the chosen look into the tokens ([portable.md](references/portable.md)), then make `screens/<id>.html` for the screens the user names, run `gdt html`, and hand them over with `gdt share <id>`. Say that the page was not used.

## Editing without the flow

`screens/<id>.html` is the only source of a screen, and you may edit it directly at any time, for example for a small change. Read the current file right before editing, leave the generated `gdt-tokens` and `gdt-runtime` blocks alone, then run `gdt html`: it refreshes the tokens in every screen and reports what is wrong, with exit code 1 on errors. An open page shows the change by itself. File layout, assets and chat apps without folder access: [portable.md](references/portable.md).

To retune the whole design, change a token (`gdt set-token <path> '<value>'`), not the screens.

## Feedback and handoff

- Comments the user left on screens are in `ui-feedback.json`: `gdt feedback prompt` prints the open ones. After fixing one, run `gdt feedback review --id <id> --summary "<what changed>"`. Only the user marks it resolved.
- `gdt validate` and `gdt audit` check the project. `gdt handoff` writes the implementation guide to `design-handoff/guide/`. The screen HTML stays the source of truth for re-implementation; the guide must not contain guesses.

## References

Read these when the work at hand needs them.

- [portable.md](references/portable.md): project files, the layout of a screen file, assets, older projects.
- [authoring-screens-and-concepts.md](references/authoring-screens-and-concepts.md): material for a screen made without the flow, and the draft format of the MCP tool `submit_concept_drafts`.
- [implementation-guide.md](references/implementation-guide.md): behavior contract, overflow policy, token tiers, audit, guide output, defect classes.
- [custom-widgets-and-screens.md](references/custom-widgets-and-screens.md): JSON formats of reusable compounds and recipes.
- [token-taxonomy.md](references/token-taxonomy.md): motion clips, recipes, component styles, token overrides.
- [token-reference-files.md](references/token-reference-files.md): token values in CSS, C++, GDScript and USS syntax.
