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
const LONG_WAVE = `M-16.7 19.5${" c1.6-1.2 3.2-1.2 4.8 0s3.2 1.2 4.8 0".repeat(5)}`;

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

const SVG_PROPS = {
  width: "22",
  height: "22",
  viewBox: "0 0 24 24",
  fill: "none",
  "aria-hidden": true,
  className: "absolute inset-0 size-[22px]",
} as const;

function busyLayers(): ReactElement {
  const color = COLORS.busy;
  return (
    <>
      <svg data-part="fin" {...SVG_PROPS} className="loop-bob absolute inset-0 size-[22px]">
        <path d={FIN} fill={color} transform="rotate(-8 12 17)" />
      </svg>
      <span
        data-part="wave-clip"
        className="absolute overflow-hidden"
        style={{ left: "1.47px", top: "13.75px", width: "19.16px", height: "7.33px" }}
      >
        <svg
          data-part="wave"
          {...SVG_PROPS}
          className="loop-ripple absolute size-[22px] overflow-visible"
          style={{ left: "-1.47px", top: "-13.75px" }}
        >
          <path d={LONG_WAVE} stroke={color} strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </svg>
      </span>
      <svg {...SVG_PROPS}>
        <path
          data-part="wake"
          d={WAKE}
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </>
  );
}

function drawing(mood: Exclude<Mood, "busy">): ReactElement {
  const color = COLORS[mood];
  switch (mood) {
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

const ENTER = {
  initial: { y: 3, opacity: 0 },
  animate: { y: 0, opacity: 1, transition: MASCOT_ENTER },
  exit: { opacity: 0, transition: FADE_OUT },
} as const;

function moodLayer(mood: Mood): ReactElement {
  if (mood === "busy") {
    return (
      <motion.span key={mood} className="absolute inset-0" {...ENTER}>
        {busyLayers()}
      </motion.span>
    );
  }
  return (
    <motion.svg key={mood} {...SVG_PROPS} {...ENTER}>
      {drawing(mood)}
    </motion.svg>
  );
}

export function Mascot({ mood }: { mood: Mood }) {
  const reduce = usePrefersReducedMotion();
  return (
    <span data-slot="mascot" data-mood={mood} className="relative size-[22px] shrink-0">
      {reduce ? (
        mood === "busy" ? (
          <span key={mood} className="absolute inset-0">
            {busyLayers()}
          </span>
        ) : (
          <svg key={mood} {...SVG_PROPS}>
            {drawing(mood)}
          </svg>
        )
      ) : (
        <AnimatePresence initial={false} mode="popLayout">
          {moodLayer(mood)}
        </AnimatePresence>
      )}
    </span>
  );
}
