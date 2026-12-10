import type { Menu, MenuOption } from "../../shared/agents";

export type ParsedMenu = Menu & { cursor: string | null; block: string[] };

const FREE_TEXT = ["Type something else", "Type something.", "Type something", "Chat about this"];
const OPTION_ROW = /^\s*(❯\s*)?(\d+)\.\s+(.+?)\s*$/;
const CHECKBOX = /^(\[.?\]|[☐☑☒✔])/;
const TAB_MARK = /[☐☑☒✔]/;
const SEPARATOR = /^\s*─+\s*$/;
const MAX_OPTIONS = 9;

function indentOf(row: string): number {
  return row.length - row.trimStart().length;
}

function footerIndex(rows: readonly string[]): number {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index] ?? "";
    if (/enter to select/i.test(row) && /esc to cancel/i.test(row)) return index;
  }
  return -1;
}

export function parseMenu(rows: readonly string[]): ParsedMenu | null {
  const footer = footerIndex(rows);
  if (footer < 0) return null;

  let digitColumn = -1;
  for (let index = footer - 1; index >= 0; index -= 1) {
    const row = rows[index] ?? "";
    if (OPTION_ROW.test(row)) {
      digitColumn = row.search(/\d/);
      break;
    }
  }
  if (digitColumn < 0) return null;

  const found: Array<{
    key: string;
    label: string;
    detail: string[];
    cursor: boolean;
    index: number;
  }> = [];
  let pending: string[] = [];
  let stop = -1;
  for (let index = footer - 1; index >= 0; index -= 1) {
    const row = rows[index] ?? "";
    if (row.trim() === "" || SEPARATOR.test(row)) continue;
    const match = OPTION_ROW.exec(row);
    if (match && row.search(/\d/) === digitColumn) {
      found.unshift({
        key: match[2] ?? "",
        label: match[3] ?? "",
        detail: pending,
        cursor: Boolean(match[1]),
        index,
      });
      pending = [];
      continue;
    }
    if (indentOf(row) > digitColumn) {
      pending.unshift(row.trim());
      continue;
    }
    stop = index;
    break;
  }
  if (stop < 0 || found.length === 0 || found.length > MAX_OPTIONS) return null;

  const question = (rows[stop] ?? "").trim();
  if (question === "") return null;

  let start = 0;
  let separated = false;
  for (let index = stop - 1; index >= 0; index -= 1) {
    if (SEPARATOR.test(rows[index] ?? "")) {
      start = index + 1;
      separated = true;
      break;
    }
  }
  const headerFrom = separated ? start : Math.max(0, stop - 3);
  for (let index = headerFrom; index <= stop; index += 1) {
    const row = rows[index] ?? "";
    if (TAB_MARK.test(row) || (row.includes("←") && row.includes("→"))) return null;
  }
  const footerRow = rows[footer] ?? "";
  if (/\btab\b/i.test(footerRow) || /to switch/i.test(footerRow) || footerRow.includes("←/→")) {
    return null;
  }
  if (found.some((option) => [option.label, ...option.detail].some((row) => row.includes("│")))) {
    return null;
  }

  for (const [position, option] of found.entries()) {
    if (option.key !== String(position + 1)) return null;
    if (CHECKBOX.test(option.label)) return null;
  }

  const options: MenuOption[] = found
    .filter((option) => !FREE_TEXT.includes(option.label))
    .map((option) => ({
      key: option.key,
      label: option.label,
      detail: option.detail.join(" "),
    }));
  if (options.length === 0) return null;

  const last = found[found.length - 1]?.index ?? stop;
  const block = rows
    .slice(start, last + 1)
    .map((row) => row.replace(/^(\s*)❯/, "$1 ").trimEnd())
    .filter((row) => row !== "" && !SEPARATOR.test(row));

  return {
    question,
    options,
    cursor: found.find((option) => option.cursor)?.key ?? null,
    block,
    signature: block.join("\n"),
  };
}
