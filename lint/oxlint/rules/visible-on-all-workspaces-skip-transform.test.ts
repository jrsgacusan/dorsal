import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { visibleOnAllWorkspacesSkipTransform } from "./visible-on-all-workspaces-skip-transform";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

ruleTester.run("visible-on-all-workspaces-skip-transform", visibleOnAllWorkspacesSkipTransform, {
  valid: [
    "win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })",
    "win.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true })",
    'win.setVisibleOnAllWorkspaces(true, { "skipTransformProcessType": true })',
  ],
  invalid: [
    {
      code: "win.setVisibleOnAllWorkspaces(true)",
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: "win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })",
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: "win.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: false })",
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: "win.setVisibleOnAllWorkspaces(true, opts)",
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: 'win["setVisibleOnAllWorkspaces"](true)',
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: "win[`setVisibleOnAllWorkspaces`](true, { visibleOnFullScreen: true })",
      errors: [{ messageId: "missingSkipTransform" }],
    },
    {
      code: "win.setVisibleOnAllWorkspaces(true, { skipTransformProcessType })",
      errors: [{ messageId: "missingSkipTransform" }],
    },
  ],
});
