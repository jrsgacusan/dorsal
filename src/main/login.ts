export type LoginItemApp = {
  getLoginItemSettings(): { openAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean }): void;
};

export function createLoginItem(app: LoginItemApp): {
  enabled(): boolean;
  set(next: boolean): void;
} {
  return {
    enabled: () => app.getLoginItemSettings().openAtLogin,
    set: (next) => app.setLoginItemSettings({ openAtLogin: next }),
  };
}
