import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

type Node = {
  type: string;
  value?: string;
  alt?: string | null;
  children?: Node[];
};

const INLINE = new Set([
  "strong",
  "emphasis",
  "delete",
  "link",
  "linkReference",
  "footnoteReference",
]);
const SILENT = new Set(["html", "definition", "footnoteDefinition", "yaml"]);

const processor = unified().use(remarkParse).use(remarkGfm);

function collect(node: Node, out: string[]) {
  if (SILENT.has(node.type)) return;
  if (node.type === "break") {
    out.push(" ");
    return;
  }
  if (node.type === "image" || node.type === "imageReference") {
    out.push(node.alt ?? "");
    return;
  }
  if (node.children === undefined) {
    out.push(node.value ?? "");
    return;
  }
  const block = !INLINE.has(node.type);
  if (block) out.push(" ");
  for (const child of node.children) collect(child, out);
  if (block) out.push(" ");
}

export function plainText(markdown: string): string {
  const tree: Node = processor.parse(markdown);
  const out: string[] = [];
  collect(tree, out);
  return out.join("").replace(/\s+/g, " ").trim();
}
