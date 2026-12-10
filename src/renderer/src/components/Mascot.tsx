import { motion } from "motion/react";
import { useContext, useId } from "react";
import { SKIM_MOTION } from "../../../shared/motion";
import { SKIM_PAINT, type SkimFinish } from "../../../shared/theme";
import { SkimContext, type SkimSurface } from "@/hooks/useSkim";
import type { Mood } from "@/lib/summary";

const COAT =
  "M6 41C8 32 16 21 27 13 36 7 44 4 49 4c2 0 2 1 1 3-5 10-6 16-2 22 3 4 8 6 9 11 2 9-7 13-20 14-12 1-25 0-29-4-3-2-3-6-2-9Z";
const SIZE_CLASS = {
  24: "size-6",
  28: "size-7",
  32: "size-8",
  42: "size-[42px]",
  52: "size-[52px]",
};
const EXPRESSIONS: Partial<Record<Mood, string>> = {
  done: "M26 34q4-5 7-1m7-2q3-4 6-1m-13 9q4 7 8-1Z",
  error: "m26 30 6 6m-6 0 6-6m8-2 5 5m-5 0 5-5m-12 13 3-2 2 1 2-2",
  sleeping: "M26 34q4 3 7-1m7-2q3 3 6-1m-12 9q2 1 4 0",
};

export function Mascot({
  mood,
  surface,
  size = surface === "pill" ? 28 : 32,
  finish,
}: {
  mood: Mood;
  surface?: SkimSurface;
  size?: keyof typeof SIZE_CLASS;
  finish?: SkimFinish;
}) {
  const { preferences, cue } = useContext(SkimContext);
  const clip = useId();
  if (!preferences.enabled) return null;
  const material = finish ?? preferences.finish;
  const paint = SKIM_PAINT[material];
  const event = cue?.surface === surface ? cue : null;
  const gesture = event?.gesture;
  const movement = gesture ? SKIM_MOTION[gesture] : null;
  const transition = {
    duration: movement?.duration ?? 0,
    delay: event?.delay ?? 0,
    ease: "easeInOut" as const,
  };
  const expression = EXPRESSIONS[mood === "off" ? "sleeping" : mood];
  const swimming = mood === "busy" && surface !== undefined && !preferences.still;
  const outline = material === "Die-cut" ? 3.3 : 1.7;
  const hatched = material === "Risograph" || material === "Blueprint" || material === "Phosphor";
  const pose =
    mood === "busy"
      ? "rotate(-6 32 48)"
      : mood === "sleeping" || mood === "off"
        ? "translate(0 5) rotate(-9 32 48) scale(1 .91)"
        : undefined;
  return (
    <svg
      width={size}
      height={size}
      className={`${SIZE_CLASS[size]} shrink-0 overflow-visible`}
      viewBox={surface === "pill" ? "0 -3 64 64" : "0 0 64 64"}
      aria-hidden="true"
      data-slot="mascot"
      data-mood={mood}
      data-finish={material}
      data-gesture={gesture}
      opacity={mood === "off" ? 0.6 : 1}
    >
      <defs>
        <clipPath id={clip}>
          <path d={COAT} />
        </clipPath>
        <clipPath id={clip + "-water"}>
          <rect x="7" y="49" width="47" height="13" />
        </clipPath>
      </defs>
      <g transform={pose}>
        <g className={swimming ? "loop-bob" : undefined}>
          <motion.g
            key={event?.id ?? "rest"}
            style={{ transformOrigin: "32px 49px", transformBox: "view-box" }}
            initial={movement ? { transform: movement.transform[0] } : false}
            animate={movement ? { transform: movement.transform } : undefined}
            transition={transition}
          >
            <path
              d="M47 39q6-3 11-9 3-3 4-1 1 6-8 14l-5 2Z"
              fill={paint.belly}
              stroke={paint.seam}
              strokeWidth={outline}
            />
            <path d={COAT} fill={paint.coat} stroke={paint.seam} strokeWidth={outline} />
            <g clipPath={`url(#${clip})`}>
              <path
                d="M34 4 53 0l-2 10q-7 1-15-2Z M29 11q8 5 20 6l1-3q-9 0-17-5Z"
                fill={paint.cap}
              />
              <path d="M2 48q33 8 57-7l-2 19H2Z" fill={paint.belly} />
              {hatched && (
                <path
                  d="m9 42 8-8m-5 11 8-8m-4 11 7-7m17 9 7-7m-2 9 7-7"
                  fill="none"
                  stroke={paint.seam}
                  opacity=".5"
                  strokeWidth=".9"
                />
              )}
            </g>
            {expression ? (
              <path
                d={expression}
                fill="none"
                stroke={paint.eye}
                strokeWidth="2"
                strokeLinecap="round"
              />
            ) : (
              <>
                <g fill={paint.eye}>
                  <ellipse cx="30" cy="34" rx="3.5" ry="4.7" />
                  <ellipse cx="44" cy="32" rx="3" ry="4.1" />
                </g>
                <g fill={paint.coat}>
                  <circle cx="31" cy="32.5" r="1" />
                  <circle cx="45" cy="30.5" r=".9" />
                </g>
                {mood === "needs-you" ? (
                  <ellipse cx="37" cy="40" rx="2.2" ry="2.8" fill={paint.eye} />
                ) : (
                  <path
                    d="M34 40q3 3 6-1"
                    fill="none"
                    stroke={paint.eye}
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                )}
              </>
            )}
            <motion.path
              style={{ transformOrigin: "16px 43px", transformBox: "view-box" }}
              animate={gesture === "salute" ? { rotate: [0, 38, 16, 0] } : undefined}
              transition={transition}
              d="M22 44q-5 7-14 9-4 1-4-2 1-4 8-11"
              fill={paint.belly}
              stroke={paint.seam}
              strokeWidth={outline}
              strokeLinecap="round"
            />
          </motion.g>
        </g>
      </g>
      {swimming ? (
        <g clipPath={`url(#${clip}-water)`}>
          <path
            className="loop-ripple"
            d="M-17 54q4-2.7 8 0t8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0"
            fill="none"
            stroke={paint.belly}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <motion.path
          key={`water-${event?.id ?? "rest"}`}
          style={{ transformOrigin: "31px 54px", transformBox: "view-box" }}
          animate={
            gesture === "breach"
              ? { scaleX: [0.7, 1.22, 0.82, 1.23, 1], opacity: [0.2, 1, 0.4, 1, 1] }
              : undefined
          }
          transition={transition}
          d="M8 53q10 3 21 2m9-1q9-1 14-3"
          fill="none"
          stroke={paint.belly}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
