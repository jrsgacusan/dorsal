import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { FADE_IN, SKIM_MOTION, type SkimGesture } from "../../../shared/motion";
import { DEFAULT_SKIM, type SkimPreferences } from "../../../shared/theme";
import type { Mood } from "@/lib/summary";

export type SkimSurface = "pill" | "nudge" | "header" | "empty";
type Cue = { id: number; gesture: SkimGesture; surface: SkimSurface; delay: number };
type Stage = {
  surface: SkimSurface | null;
  mood: Mood;
  loading: boolean;
  visible: boolean;
  placement: string;
  nudgeId: string | null;
};
type Playback = { mood: Mood; preferences: SkimPreferences; cue: Cue | null; greet: () => void };

export const SkimContext = createContext<Playback>({
  mood: "idle",
  preferences: DEFAULT_SKIM,
  cue: null,
  greet: () => undefined,
});

const REACTIONS: Partial<Record<Mood, SkimGesture>> = {
  busy: "start",
  done: "nod",
  error: "flinch",
  sleeping: "sleep",
};

function takeOnce(storage: "localStorage" | "sessionStorage", key: string): boolean {
  try {
    if (window[storage].getItem(key)) return false;
    window[storage].setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

export function useSkim(stage: Stage, preferences: SkimPreferences, reduced: boolean): Playback {
  const { surface, mood, loading, visible, placement, nudgeId } = stage;
  const permitted = preferences.enabled && !preferences.still && !reduced && visible;
  const previous = useRef<(Stage & { permitted: boolean }) | null>(null);
  const serial = useRef(0);
  const [cue, setCue] = useState<Cue | null>(null);
  const play = useCallback((target: SkimSurface, gesture: SkimGesture, delay = 0) => {
    setCue({ surface: target, gesture, delay, id: ++serial.current });
  }, []);
  useEffect(() => {
    const last = previous.current;
    previous.current = { surface, mood, loading, visible, placement, nudgeId, permitted };
    const observeQuestion = nudgeId !== null && (surface !== "pill" || !visible);
    const fresh =
      observeQuestion &&
      takeOnce("sessionStorage", "dorsal.skim.nudge." + nudgeId) &&
      surface === "nudge";
    if (!last) {
      if (
        visible &&
        takeOnce("localStorage", "dorsal.skim.introduced") &&
        permitted &&
        surface === "pill" &&
        !nudgeId
      )
        play("pill", "launch");
      return;
    }
    if (!permitted || !last.permitted || placement !== last.placement) {
      setCue(null);
      return;
    }
    if (fresh) {
      play("nudge", "breach");
      return;
    }
    if (surface === "header" && (last.surface === "pill" || last.surface === "nudge") && !loading) {
      play("header", "salute", FADE_IN.delay);
      return;
    }
    if (
      mood !== last.mood &&
      !last.loading &&
      ((surface === "pill" && last.surface === "pill") ||
        (surface === "empty" && last.surface === "header"))
    ) {
      const gesture = REACTIONS[mood];
      if (gesture) {
        play(surface, gesture);
        return;
      }
    }
    if (
      surface !== last.surface ||
      (mood !== last.mood && !last.loading) ||
      nudgeId !== last.nudgeId
    )
      setCue(null);
  }, [surface, mood, loading, visible, placement, nudgeId, permitted, play]);

  useEffect(() => {
    if (!cue) return;
    const timer = setTimeout(
      () => setCue(null),
      (SKIM_MOTION[cue.gesture].duration + cue.delay) * 1000,
    );
    return () => clearTimeout(timer);
  }, [cue]);

  const active = permitted && cue?.surface === surface ? cue : null;
  return {
    mood,
    preferences,
    cue: active,
    greet: () => {
      if (permitted && surface === "pill" && !active && mood !== "needs-you")
        play("pill", "salute");
    },
  };
}
