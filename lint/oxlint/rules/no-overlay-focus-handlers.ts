import { defineRule } from "@oxlint/plugins";

const LISTENER_METHODS = new Set(["on", "once", "addListener", "prependListener"]);
const FOCUS_EVENTS = new Set(["focus", "blur"]);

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
        if (callee.type !== "MemberExpression" || callee.computed) return;
        if (callee.property.type !== "Identifier") return;
        if (!LISTENER_METHODS.has(callee.property.name)) return;
        const target = callee.object;
        if (
          target.type === "MemberExpression" &&
          target.property.type === "Identifier" &&
          target.property.name === "webContents"
        ) {
          return;
        }
        const event = node.arguments[0];
        if (event?.type !== "Literal" || typeof event.value !== "string") return;
        if (!FOCUS_EVENTS.has(event.value)) return;
        context.report({ messageId: "focusHandler", node });
      },
    };
  },
});
