import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

function staticString(node: ESTree.Node): string | undefined {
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

function keyName(
  property: ESTree.ObjectProperty | ESTree.ObjectMethodProperty,
): string | undefined {
  if (!property.computed && property.key.type === "Identifier") return property.key.name;
  return staticString(property.key);
}

function setsSkipTransform(options: ESTree.Argument | undefined): boolean {
  if (options?.type !== "ObjectExpression") return false;
  return options.properties.some(
    (property) =>
      property.type === "Property" &&
      keyName(property) === "skipTransformProcessType" &&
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
        if (callee.type !== "MemberExpression") return;
        if (memberName(callee) !== "setVisibleOnAllWorkspaces") return;
        if (setsSkipTransform(node.arguments[1])) return;
        context.report({ messageId: "missingSkipTransform", node });
      },
    };
  },
});
