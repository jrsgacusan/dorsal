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
const SILENT = new Set(["definition", "footnoteDefinition", "yaml"]);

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
  if (node.type === "text") {
    out.push((node.value ?? "").replaceAll("|", " "));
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
  const collected = out.join("").replace(/\s+/g, " ").trim();
  if (collected === "") return markdown.replace(/\s+/g, " ").trim();
  return collected;
}
