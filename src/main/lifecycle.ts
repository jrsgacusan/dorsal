export type Deps<P extends { showInactive(): void }, T> = {
  requestLock(): boolean;
  quit(): void;
  hideDock(): void;
  onSecondInstance(handler: () => void): void;
  whenReady(): Promise<void>;
  createPill(): P;
  createTray(pill: P): T;
  onReady?(pill: P): void;
  showPill?(pill: P): void;
};

export type Running<P, T> = { pill: P; tray: T };

export async function start<P extends { showInactive(): void }, T>(
  deps: Deps<P, T>,
): Promise<Running<P, T> | undefined> {
  if (!deps.requestLock()) {
    deps.quit();
    return undefined;
  }
  let pill: P | undefined;
  deps.onSecondInstance(() => {
    if (!pill) return;
    if (deps.showPill) deps.showPill(pill);
    else pill.showInactive();
  });
  deps.hideDock();
  await deps.whenReady();
  pill = deps.createPill();
  const tray = deps.createTray(pill);
  deps.onReady?.(pill);
  return { pill, tray };
}
