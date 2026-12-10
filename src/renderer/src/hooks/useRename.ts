import { useEffect, useRef, useState } from "react";
import type { RenameResult } from "../../../shared/agents";

type State = { editing: boolean; draft: string; saving: boolean; error: string | null };

const IDLE: State = { editing: false, draft: "", saving: false, error: null };

export function useRename(
  onRename: (title: string) => Promise<RenameResult>,
  keyboard: (take: boolean) => void,
) {
  const [state, setState] = useState<State>(IDLE);
  const active = useRef(false);
  const busy = useRef(false);
  const session = useRef(0);
  const mounted = useRef(true);
  const release = useRef(keyboard);
  release.current = keyboard;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (active.current) {
        active.current = false;
        release.current(false);
      }
    };
  }, []);

  function close() {
    active.current = false;
    session.current += 1;
    setState(IDLE);
    keyboard(false);
  }

  function start(current: string) {
    active.current = true;
    session.current += 1;
    setState({ editing: true, draft: current, saving: busy.current, error: null });
    keyboard(true);
  }

  function setDraft(value: string) {
    setState((previous) => ({ ...previous, draft: value }));
  }

  async function save(current: string) {
    if (!active.current || busy.current) return;
    const title = state.draft.trim();
    if (title === current) {
      close();
      return;
    }
    const mine = session.current;
    busy.current = true;
    setState((previous) => ({ ...previous, saving: true, error: null }));
    let failure: string | null = null;
    try {
      const result = await onRename(title);
      if (!result.ok) failure = result.message;
    } catch (thrown) {
      console.error("rename failed", thrown);
      failure = thrown instanceof Error ? thrown.message : "Unknown error";
    }
    busy.current = false;
    if (!mounted.current || session.current !== mine) return;
    if (failure === null) {
      close();
      return;
    }
    setState((previous) => ({ ...previous, saving: false, error: failure }));
  }

  function cancel() {
    if (!active.current || busy.current) return;
    close();
  }

  return { ...state, start, setDraft, save, cancel };
}

export type RenameControl = ReturnType<typeof useRename>;
