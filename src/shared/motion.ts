export const OPEN_MS = 360;
export const CLOSE_MS = 225;
export const OPEN_EASING = "cubic-bezier(0.34, 1.3, 0.64, 1)";
export const CLOSE_EASING = "cubic-bezier(0.4, 0, 0.6, 1)";

export const OPEN_SPRING = {
  type: "spring",
  visualDuration: OPEN_MS / 1000,
  bounce: 0.18,
} as const;
export const CLOSE_SPRING = {
  type: "spring",
  visualDuration: CLOSE_MS / 1000,
  bounce: 0,
} as const;
export const INSTANT = { duration: 0 } as const;
export const FADE_OUT = { duration: 0.1, ease: "easeOut" } as const;
export const SKIM_MOTION = {
  start: { duration: 0.28, transform: ["none", "rotate(-10deg) translateY(-2px)", "none"] },
  breach: {
    duration: 1.08,
    transform: [
      "none",
      "translateY(3px) scale(1.12,.84)",
      "translateY(-10px) rotate(-11deg) scale(.9,1.12)",
      "translateY(2px) scale(1.13,.83)",
      "translateY(-7px) rotate(9deg) scale(.95,1.06)",
      "translateY(1px) scale(1.06,.94)",
      "none",
    ],
  },
  nod: {
    duration: 0.46,
    transform: ["none", "rotate(-10deg) translateY(-3px)", "rotate(7deg)", "none"],
  },
  flinch: {
    duration: 0.36,
    transform: ["none", "rotate(-12deg)", "rotate(7deg)", "rotate(-3deg)", "none"],
  },
  salute: { duration: 0.32, transform: ["none", "rotate(-8deg) translateY(-2px)", "none"] },
  launch: {
    duration: 0.6,
    transform: ["translateY(8px) scale(1.05,.79)", "translateY(-4px) scale(.96,1.05)", "none"],
  },
  sleep: { duration: 0.4, transform: ["rotate(6deg) translateY(-3px)", "rotate(-4deg)", "none"] },
};
export type SkimGesture = keyof typeof SKIM_MOTION;
export const FADE_IN = { duration: 0.16, delay: 0.28, ease: "easeOut" } as const;
export const FILLET_FADE_IN = { duration: FADE_IN.duration, ease: FADE_IN.ease } as const;
export const PILL_FADE_IN = {
  duration: 0.1,
  delay: (CLOSE_MS - 100) / 1000,
  ease: "easeOut",
} as const;
export const OPENING_MS = OPEN_MS + FADE_IN.delay * 1000;
export const COLLAPSE_CONTENT_MS = 160;
export const CHAT_WAIT_MS = 600;
export const COLLAPSE_LAND_MS = COLLAPSE_CONTENT_MS + CLOSE_MS;
export const COLLAPSE_ROW_FADE = { duration: 0.09, ease: "easeIn" } as const;
export const COLLAPSE_CONTENT_FADE = {
  duration: COLLAPSE_CONTENT_MS / 1000,
  ease: "easeIn",
} as const;

export function collapseRowDelay(fromBottom: number, count: number): number {
  return fromBottom * Math.min(0.02, 0.07 / Math.max(1, count - 1));
}
export const RELOCATE_DEADLINE_MS = 1200;
export const RELOCATE_FADE = { duration: 0.18, ease: "easeInOut" } as const;
export const ROW_STAGGER_S = 0.04;

export function rowDelay(index: number): number {
  return FADE_IN.delay + index * ROW_STAGGER_S;
}

export const LOOP_SPIN_S = 1;
export const LOOP_BOB_S = 2.4;
export const LOOP_RIPPLE_S = 1.6;
export const LOOP_SHIMMER_S = 2.4;
export const LOOP_VARS: Record<
  "--loop-spin" | "--loop-bob" | "--loop-ripple" | "--loop-shimmer",
  string
> = {
  "--loop-spin": `${LOOP_SPIN_S}s`,
  "--loop-bob": `${LOOP_BOB_S}s`,
  "--loop-ripple": `${LOOP_RIPPLE_S}s`,
  "--loop-shimmer": `${LOOP_SHIMMER_S}s`,
};
export const STATE_POP = { type: "spring", visualDuration: 0.22, bounce: 0.2 } as const;
export const STATE_POPOUT = { duration: 0.12, ease: "easeIn" } as const;
