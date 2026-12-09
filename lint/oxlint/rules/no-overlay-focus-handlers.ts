import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const LISTENER_METHODS = new Set(["on", "once", "addListener", "prependListener"]);
const FOCUS_EVENTS = new Set(["focus", "blur"]);

function staticString(node: ESTree.Node | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

function memberName(member: ESTree.MemberExpression): string | undefined {
  if (!member.computed) {
    return member.property.type === "Identifier" ? member.property.name : undefined;
  }
  return staticString(member.property);
}

export const noOverlayFocusHandlers = defineRule({
  meta: {
    type: "problem",
    messages: {
      focusHandler:
        "The overlay must not react to focus or blur; it never takes focus, so these handlers only hide bugs.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        const method = memberName(callee);
        if (method === undefined || !LISTENER_METHODS.has(method)) return;
        const target = callee.object;
        if (target.type === "MemberExpression" && memberName(target) === "webContents") {
          return;
        }
        const event = staticString(node.arguments[0]);
        if (event === undefined || !FOCUS_EVENTS.has(event)) return;
        context.report({ messageId: "focusHandler", node });
      },
    };
  },
});
