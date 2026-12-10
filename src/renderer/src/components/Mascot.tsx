import { AnimatePresence, motion } from "motion/react";
import type { ReactElement } from "react";
import { FADE_OUT, MASCOT_ENTER } from "../../../shared/motion";
import { MARK_COLOR } from "./StateMark";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { Mood } from "@/lib/mood";

const FIN = "M6 17.5C7.6 12.4 10.6 6.9 16.6 5.2c-1.2 4.2-.6 8.7 2.4 12.3Z";
const FIN_LOW = "M8.4 19.5c1-2.8 3-5.6 6.4-6.6-.6 2.3-.2 4.5 1.6 6.6Z";
const WAVE = "M2.5 19.5c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0 3.2-1.2 4.8 0 3.2 1.2 4.8 0";
const WAKE = "M1.8 13.4h2.6M1.4 10.4h2.2";

const COLORS: Record<Mood, string> = {
  busy: MARK_COLOR.working,
  "needs-you": MARK_COLOR["needs-you"],
  done: MARK_COLOR["your-turn"],
  off: MARK_COLOR.done,
};

function Wave({ color }: { color: string }) {
  return (
    <path
      data-part="wave"
      d={WAVE}
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      fill="none"
    />
  );
}

function drawing(mood: Mood): ReactElement {
  const color = COLORS[mood];
  switch (mood) {
    case "busy":
      return (
        <>
          <path data-part="fin" d={FIN} fill={color} transform="rotate(-8 12 17)" />
          <Wave color={color} />
          <path
            data-part="wake"
            d={WAKE}
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
          />
        </>
      );
    case "needs-you":
      return (
        <>
          <path data-part="fin" d={FIN} fill={color} />
          <Wave color={color} />
          <circle data-part="alert" cx="20.6" cy="3.8" r="1.8" fill={color} />
        </>
      );
    case "done":
      return (
        <>
          <path data-part="fin" d={FIN} fill={color} />
          <Wave color={color} />
        </>
      );
    case "off":
      return (
        <g opacity="0.6">
          <path data-part="fin-low" d={FIN_LOW} fill={color} />
          <Wave color={color} />
        </g>
      );
  }
}

const SVG_PROPS = {
  width: "22",
  height: "22",
  viewBox: "0 0 24 24",
  fill: "none",
  "aria-hidden": true,
  className: "absolute inset-0",
} as const;

export function Mascot({ mood }: { mood: Mood }) {
  const reduce = usePrefersReducedMotion();
  return (
    <span data-slot="mascot" data-mood={mood} className="relative size-[22px] shrink-0">
      {reduce ? (
        <svg key={mood} {...SVG_PROPS}>
          {drawing(mood)}
        </svg>
      ) : (
        <AnimatePresence initial={false} mode="popLayout">
          <motion.svg
            key={mood}
            {...SVG_PROPS}
            initial={{ y: 3, opacity: 0 }}
            animate={{ y: 0, opacity: 1, transition: MASCOT_ENTER }}
            exit={{ opacity: 0, transition: FADE_OUT }}
          >
            {drawing(mood)}
          </motion.svg>
        </AnimatePresence>
      )}
    </span>
  );
}
