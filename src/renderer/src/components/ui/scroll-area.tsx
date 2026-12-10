import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import type { CSSProperties, ReactNode, Ref, UIEvent } from "react";
import { cn } from "@/lib/utils";

type ScrollAreaProps = {
  className?: string;
  viewportClassName?: string;
  style?: CSSProperties;
  viewportRef?: Ref<HTMLDivElement>;
  onViewportScroll?: (event: UIEvent<HTMLDivElement>) => void;
  children: ReactNode;
};

export function ScrollArea({
  className,
  viewportClassName,
  style,
  viewportRef,
  onViewportScroll,
  children,
}: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" className={cn("relative", className)}>
      <ScrollAreaPrimitive.Viewport
        data-slot="scroll-viewport"
        ref={viewportRef}
        onScroll={onViewportScroll}
        style={style}
        className={cn(
          "mask-linear-[to_bottom,transparent_0,black_min(24px,var(--scroll-area-overflow-y-start)),black_calc(100%_-_min(24px,var(--scroll-area-overflow-y-end,24px))),transparent_100%] mask-no-repeat overscroll-contain outline-none",
          viewportClassName,
        )}
      >
        <ScrollAreaPrimitive.Content style={{ minWidth: 0 }}>
          {children}
        </ScrollAreaPrimitive.Content>
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        keepMounted
        className="pointer-events-none absolute inset-y-1 right-0.5 flex w-1.5 justify-center opacity-0 transition-opacity data-hovering:pointer-events-auto data-hovering:opacity-100 data-scrolling:pointer-events-auto data-scrolling:opacity-100 data-scrolling:duration-0"
      >
        <ScrollAreaPrimitive.Thumb className="w-1.5 rounded-full bg-text-1/30" />
      </ScrollAreaPrimitive.Scrollbar>
    </ScrollAreaPrimitive.Root>
  );
}
