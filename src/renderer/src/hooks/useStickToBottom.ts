import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

const BOTTOM_THRESHOLD = 24;

export function useStickToBottom(
  viewport: RefObject<HTMLDivElement | null>,
  signature: string,
): { atBottom: boolean; onScroll: () => void } {
  const stuck = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  const onScroll = useCallback(() => {
    const element = viewport.current;
    if (!element) return;
    const near =
      element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_THRESHOLD;
    stuck.current = near;
    setAtBottom(near);
  }, [viewport]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || !stuck.current) return;
    element.scrollTop = element.scrollHeight;
  }, [signature, viewport]);

  return { atBottom, onScroll };
}
