import { afterAll, beforeAll } from "vitest";

export function useJavaScriptAnimations() {
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
  beforeAll(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
  });
  afterAll(() => {
    if (descriptor) Object.defineProperty(Element.prototype, "animate", descriptor);
  });
}
