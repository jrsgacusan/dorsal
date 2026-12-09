import { definePlugin } from "@oxlint/plugins";
import { noOverlayFocusHandlers } from "./rules/no-overlay-focus-handlers.ts";
import { orcaCommandBoundary } from "./rules/orca-command-boundary.ts";
import { visibleOnAllWorkspacesSkipTransform } from "./rules/visible-on-all-workspaces-skip-transform.ts";

export default definePlugin({
  meta: { name: "dorsal" },
  rules: {
    "no-overlay-focus-handlers": noOverlayFocusHandlers,
    "orca-command-boundary": orcaCommandBoundary,
    "visible-on-all-workspaces-skip-transform": visibleOnAllWorkspacesSkipTransform,
  },
});
