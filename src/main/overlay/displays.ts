type DisplayEvent = "display-added" | "display-removed" | "display-metrics-changed";

export type ScreenEvents = {
  on(event: DisplayEvent, listener: () => void): unknown;
  off(event: DisplayEvent, listener: () => void): unknown;
};

const EVENTS: readonly DisplayEvent[] = [
  "display-added",
  "display-removed",
  "display-metrics-changed",
];

export function trackDisplays(
  screen: ScreenEvents,
  onChange: () => void,
  delayMs = 300,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listener = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      onChange();
    }, delayMs);
  };
  for (const event of EVENTS) screen.on(event, listener);
  return () => {
    for (const event of EVENTS) screen.off(event, listener);
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
}
