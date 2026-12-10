import { useCallback, useEffect, useRef } from "react";

export function useClickThrough(setInteractive: (interactive: boolean) => void): {
  recheck: () => void;
  follow: (ms: number) => void;
} {
  const setRef = useRef(setInteractive);
  setRef.current = setInteractive;
  const current = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);

  const update = useCallback((next: boolean) => {
    if (next === current.current) return;
    current.current = next;
    setRef.current(next);
  }, []);

  const recheck = useCallback(() => {
    const point = lastPoint.current;
    const target = point === null ? null : document.elementFromPoint(point.x, point.y);
    update(target !== null && target.closest("[data-interactive]") !== null);
  }, [update]);

  const frame = useRef<number | null>(null);

  const stopFollowing = useCallback(() => {
    if (frame.current === null) return;
    cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const follow = useCallback(
    (ms: number) => {
      stopFollowing();
      const until = performance.now() + ms;
      const tick = () => {
        recheck();
        frame.current = performance.now() < until ? requestAnimationFrame(tick) : null;
      };
      frame.current = requestAnimationFrame(tick);
    },
    [recheck, stopFollowing],
  );

  useEffect(() => stopFollowing, [stopFollowing]);

  useEffect(() => {
    current.current = false;
    setRef.current(false);

    function onMove(event: PointerEvent) {
      lastPoint.current = { x: event.clientX, y: event.clientY };
      const target = event.target;
      update(target instanceof Element && target.closest("[data-interactive]") !== null);
    }

    function onLeave() {
      lastPoint.current = null;
      update(false);
    }

    document.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [update]);

  return { recheck, follow };
}
