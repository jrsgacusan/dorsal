import type { OverlayMode } from "../agents/plan";

export function createModeTracker(onMode: (mode: OverlayMode) => void) {
  let visible = true;
  let expanded = false;
  let reported: OverlayMode = "collapsed";

  function derive(): OverlayMode {
    if (!visible) return "hidden";
    return expanded ? "expanded" : "collapsed";
  }

  function report() {
    const next = derive();
    if (next === reported) return;
    reported = next;
    onMode(next);
  }

  return {
    setVisible(next: boolean) {
      visible = next;
      report();
    },
    setExpanded(next: boolean) {
      expanded = next;
      report();
    },
  };
}
