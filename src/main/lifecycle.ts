type Deps = {
  requestLock(): boolean;
  quit(): void;
  hideDock(): void;
  onSecondInstance(handler: () => void): void;
  whenReady(): Promise<void>;
  createPill(): { showInactive(): void };
  createTray(pill: unknown): void;
};

export async function start(deps: Deps): Promise<void> {
  if (!deps.requestLock()) {
    deps.quit();
    return;
  }
  deps.hideDock();
  await deps.whenReady();
  const pill = deps.createPill();
  deps.createTray(pill);
  deps.onSecondInstance(() => {
    pill.showInactive();
  });
}
