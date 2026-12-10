# Dorsal

Always-on-top macOS overlay (Electron) that shows what Orca's coding agents are doing and lets you answer or chat with one. Work items and the design live in GitHub issues on jrsgacusan/dorsal.

## Rules

- No code comments of any kind, including lint or type suppression directives. The linter enforces this.
- Add a Markdown file only when people need it to use or work on Dorsal, such as this file or README.md. Specs, plans, research and notes go in GitHub issues.
- When an agent makes a mistake, turn it into a lint rule with a test instead of writing guidance.
- Use established, modern libraries before writing our own UI, state or Electron plumbing.
- Orca CLI calls live in one module and never use launch, create, rm, hooks or plugin install.
- Never add a `Co-Authored-By` trailer to commits.
- `pnpm check` is the gate before every push, run by the pre-push hook that `pnpm install` sets up (simple-git-hooks). It runs oxfmt, oxlint, ast-grep scan and test, `tsc -b` and Vitest. Commits do not need it.
- Never add CI: no GitHub Actions workflows, jobs or CI steps. The pre-push `pnpm check` is the gate.
- Keep every issue in its proper state. Put `Closes #<n>` in each PR body so the issue closes when the PR merges, and close an issue as completed when its work is done another way.
- Lint rules live in `lint/`: ast-grep YAML rules with tests in `lint/ast-grep`, logic rules in the oxlint plugin in `lint/oxlint`.

## Work Source

- type: github
- project: jrsgacusan/dorsal
