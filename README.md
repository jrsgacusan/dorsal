# Dorsal

A small tab at the top of your Mac that shows what your [Orca](https://www.onorca.dev) coding agents are doing. When one needs you, you answer it right there, so Orca can stay minimized.

<a href="docs/assets/dorsal.mp4"><img src="docs/assets/dorsal.gif" alt="Dorsal: an agent asks a question, you reply from the nudge" width="100%"></a>

Click it for the full-quality video.

## What it does

- **Every agent at a glance.** A pill in the menu bar area shows how many agents are working, done, or need you. Expand it for the full list: title, repo and worktree, last message and how long ago.
- **Needs you first.** An agent that is blocked, waiting, or ends its turn with a question turns the pill amber and shows a short nudge with the question in full.
- **Answer without switching apps.** Type a reply in the nudge or open a chat with one agent. Dorsal gives the keyboard back to the app you were in.
- **Jump to Orca when you need to.** Show in Orca opens that agent's terminal. Menu prompts (permissions, plan approval) are answered in Orca.
- **Stays out of the way.** No focus stealing, no sounds, no polling while hidden. Show or hide it with ⌥⇧⌘D.
- **Yours to style.** Placement over the menu bar or in a corner, themes, accent colours and a glass look, in Settings.

Dorsal only reads from Orca. It changes nothing in your agents' CLIs or configs.

## Install on a Mac

Dorsal is not notarized and has no download yet, so you build it on your own Mac. It takes a few minutes.

You need:

- macOS on Apple Silicon or Intel
- [Orca](https://www.onorca.dev) installed in Applications, with some agents running
- Xcode Command Line Tools: `xcode-select --install`
- Node.js 24 or later
- pnpm, through Corepack: `corepack enable`

Then build and install it:

```sh
git clone https://github.com/jrsgacusan/dorsal.git
cd dorsal
pnpm install
pnpm package
ditto dist/mac*/Dorsal.app /Applications/Dorsal.app
open /Applications/Dorsal.app
```

Dorsal has no Dock icon. Look for the pill at the top of the screen, or press ⌥⇧⌘D.

To update, quit Dorsal, then run `git pull`, `pnpm install`, `pnpm package` and the `ditto` line again.

## Troubleshooting

- **The list says "Orca CLI not found".** Dorsal looks for the Orca CLI in `/Applications/Orca.app`, `~/Applications/Orca.app` and `/usr/local/bin/orca`. Point it elsewhere with `ORCA_CLI_PATH`.
- **The list says "Orca isn't running".** Open Orca. Dorsal checks again every few seconds.
- **Nothing appears after opening it.** Only one Dorsal runs at a time. Quit any other copy, such as a `pnpm dev` session, then open it again.
- **The build fails on the native panel.** Install the Xcode Command Line Tools and run `pnpm install` again.

## Develop

```sh
pnpm dev
```

`pnpm check` runs formatting, lint, ast-grep rules, typecheck and tests. A pre-push hook runs it for you. Work items live in [GitHub issues](https://github.com/jrsgacusan/dorsal/issues).
