import { ArrowUpRight } from "lucide-react";
import { useRef, useState } from "react";
import type { MenuView } from "../../../shared/agents";
import { Button } from "@/components/ui/button";
import type { MenuControl } from "@/hooks/useMenu";

export function showsMenu(view: MenuView): boolean {
  return view.status === "ready";
}

export function MenuAnswers({
  control,
  onOpen,
  opening,
}: {
  control: MenuControl;
  onOpen: () => void;
  opening: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const { view } = control;
  if (view.status !== "ready") return null;
  const { menu } = view;

  async function choose(option: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setMessage(null);
    setPicked(option);
    const result = await control.pick(option, menu.signature);
    inFlight.current = false;
    setPicked(null);
    if (!result.ok) setMessage(result.message);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[12px] text-text-2">{menu.question}</p>
      <div className="flex flex-col gap-1.5">
        {menu.options.map((option) => (
          <Button
            key={option.key}
            variant="ghost"
            aria-label={`Answer ${option.label}`}
            disabled={picked !== null}
            aria-busy={picked === option.key || undefined}
            onClick={() => void choose(option.key)}
            className="h-auto flex-col items-start gap-0.5 bg-quiet px-3 py-2 text-left text-[12.5px] whitespace-normal text-text-1 hover:bg-quiet-hover"
          >
            <span>{option.label}</span>
            {option.detail && <span className="text-[11px] text-text-3">{option.detail}</span>}
          </Button>
        ))}
      </div>
      {message && (
        <p role="alert" className="m-0 text-[12px] text-amber">
          {message}
        </p>
      )}
      <Button
        variant="ghost"
        size="xs"
        disabled={opening}
        aria-busy={opening || undefined}
        onClick={onOpen}
        className="self-start bg-quiet text-[11.5px] text-text-2 hover:bg-quiet-hover"
      >
        <ArrowUpRight aria-hidden="true" />
        Open in Orca
      </Button>
    </div>
  );
}
