import { Button } from "@/components/ui/button";

export function Pill() {
  return (
    <Button
      aria-label="Dorsal: all agents done"
      className="relative mx-auto h-[34px] w-[176px] justify-center gap-2 rounded-t-none rounded-b-[16px] border-0 bg-tab py-0 pr-3 pl-2.5 text-[12.5px] leading-[18px] font-medium text-text-2 hover:bg-tab before:absolute before:top-0 before:-left-2.5 before:size-2.5 before:bg-[radial-gradient(circle_at_0_100%,transparent_10px,#0a0a0b_10.5px)] after:absolute after:top-0 after:-right-2.5 after:size-2.5 after:bg-[radial-gradient(circle_at_100%_100%,transparent_10px,#0a0a0b_10.5px)]"
    >
      <span
        data-slot="mascot"
        className="size-[22px] shrink-0 rounded-md border border-dashed border-white/40 bg-white/[0.04]"
      />
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25" stroke="#71747D" strokeWidth="1.5" />
      </svg>
      <span>All done</span>
    </Button>
  );
}
