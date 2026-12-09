import { useEffect, useRef } from "react";

export function useClickThrough(setInteractive: (interactive: boolean) => void): void {
  const setRef = useRef(setInteractive);
  setRef.current = setInteractive;

  useEffect(() => {
    let current = false;

    function update(next: boolean) {
      if (next === current) return;
      current = next;
      setRef.current(next);
    }

    function onMove(event: PointerEvent) {
      const target = event.target;
      update(target instanceof Element && target.closest("[data-interactive]") !== null);
    }

    function onLeave() {
      update(false);
    }

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);
}
