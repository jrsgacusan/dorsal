export type LoginItemApp = {
  getLoginItemSettings(): { openAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean }): void;
};

export type LoginItem = { enabled(): boolean; set(next: boolean): void };

export function createLoginItem(
  app: LoginItemApp,
  log: (line: string) => void = console.error,
): LoginItem {
  return {
    enabled: () => app.getLoginItemSettings().openAtLogin,
    set: (next) => {
      try {
        app.setLoginItemSettings({ openAtLogin: next });
        if (app.getLoginItemSettings().openAtLogin !== next) {
          log(`open at login is still ${next ? "off" : "on"}`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(`open at login could not be changed: ${message}`);
      }
    },
  };
}
