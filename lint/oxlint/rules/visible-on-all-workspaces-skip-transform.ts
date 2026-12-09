import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

function setsSkipTransform(options: ESTree.Argument | undefined): boolean {
  if (options?.type !== "ObjectExpression") return false;
  return options.properties.some(
    (property) =>
      property.type === "Property" &&
      !property.computed &&
      property.key.type === "Identifier" &&
      property.key.name === "skipTransformProcessType" &&
      property.value.type === "Literal" &&
      property.value.value === true,
  );
}

export const visibleOnAllWorkspacesSkipTransform = defineRule({
  meta: {
    type: "problem",
    messages: {
      missingSkipTransform:
        "setVisibleOnAllWorkspaces must pass { skipTransformProcessType: true } or the app turns into a Dock app.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== "MemberExpression" || callee.computed) return;
        if (callee.property.type !== "Identifier") return;
        if (callee.property.name !== "setVisibleOnAllWorkspaces") return;
        if (setsSkipTransform(node.arguments[1])) return;
        context.report({ messageId: "missingSkipTransform", node });
      },
    };
  },
});
