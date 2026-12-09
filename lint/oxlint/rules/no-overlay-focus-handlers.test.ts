import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import { noOverlayFocusHandlers } from "./no-overlay-focus-handlers";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });

ruleTester.run("no-overlay-focus-handlers", noOverlayFocusHandlers, {
  valid: [
    "win.on('closed', f)",
    "win.on('ready-to-show', f)",
    "emitter.on(name, f)",
    "win.webContents.on('focus', f)",
    "win.on(evt, f)",
    "win.on()",
  ],
  invalid: [
    { code: "win.on('focus', f)", errors: [{ messageId: "focusHandler" }] },
    { code: 'win.once("blur", f)', errors: [{ messageId: "focusHandler" }] },
    { code: "this.window.addListener('focus', f)", errors: [{ messageId: "focusHandler" }] },
    { code: "win.on(`focus`, f)", errors: [{ messageId: "focusHandler" }] },
    { code: 'win["on"]("blur", f)', errors: [{ messageId: "focusHandler" }] },
  ],
});
