import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { RenameControl } from "@/hooks/useRename";

export function RenameField({
  rename,
  current,
  className,
}: {
  rename: RenameControl;
  current: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const untouched = useRef(rename.draft === current);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.focus();
    if (untouched.current) {
      field.select();
      return;
    }
    const end = field.value.length;
    field.setSelectionRange(end, end);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      rename.cancel();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      void rename.save(current);
    }
  }

  return (
    <div className={className}>
      <input
        ref={input}
        aria-label="Session title"
        aria-busy={rename.saving || undefined}
        readOnly={rename.saving}
        placeholder={current}
        value={rename.draft}
        onChange={(event) => rename.setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => void rename.save(current)}
        className="w-full rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[13px] font-semibold text-text-1 outline-hidden select-text focus-visible:border-focus"
      />
      <p className="m-0 mt-0.5 text-[11px] font-normal text-text-3">
        Leave it empty to go back to Orca's automatic title.
      </p>
      {rename.error && (
        <p role="alert" className="m-0 mt-0.5 text-[12px] font-normal text-amber">
          Couldn't rename: {rename.error}
        </p>
      )}
    </div>
  );
}
