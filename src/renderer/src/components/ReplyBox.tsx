import { ArrowUp, Check, CircleX, LoaderCircle } from "lucide-react";
import { motion } from "motion/react";
import { useId, useRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useReply } from "@/hooks/useReply";
import type { Outgoing, ReplyStore } from "@/lib/replies";
import { INSTANT, OPEN_SPRING } from "../../../shared/motion";

export const REPLY_BAR_MAX = 152;

const FIELD_MAX = 112;

export function ReplyReceipt({
  outgoing,
  onRetry,
  onAnswer,
}: {
  outgoing: Outgoing;
  onRetry: () => void;
  onAnswer?: () => void;
}) {
  if (outgoing.status === "not-sent" && onAnswer) {
    return (
      <div className="flex items-center gap-2 text-[11px] text-text-3">
        <CircleX aria-hidden="true" className="size-3 shrink-0 text-[#EE7C73]" />
        <span role="status" className="min-w-0 truncate">
          Not sent
        </span>
        <Button
          variant="ghost"
          size="xs"
          onClick={onAnswer}
          className="ml-auto bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
        >
          Answer in Orca
        </Button>
      </div>
    );
  }
  if (outgoing.status === "failed") {
    return (
      <div className="flex items-center gap-2 text-[11px] text-text-3">
        <CircleX aria-hidden="true" className="size-3 shrink-0 text-[#EE7C73]" />
        <span role="alert" className="min-w-0 truncate">
          {outgoing.message ? `Not sent: ${outgoing.message}` : "Not sent"}
        </span>
        <Button
          variant="ghost"
          size="xs"
          onClick={onRetry}
          className="ml-auto bg-quiet text-[11.5px] text-text-1 hover:bg-quiet-hover"
        >
          Retry
        </Button>
      </div>
    );
  }
  const Icon =
    outgoing.status === "delivered"
      ? Check
      : outgoing.status === "sending"
        ? LoaderCircle
        : CircleX;
  const word =
    outgoing.status === "delivered"
      ? "Delivered"
      : outgoing.status === "sending"
        ? "Sending…"
        : "Not sent";
  return (
    <p role="status" className="m-0 flex items-center gap-1.5 text-[11px] text-text-3">
      <Icon
        aria-hidden="true"
        className={
          outgoing.status === "not-sent" ? "size-3 shrink-0 text-[#EE7C73]" : "size-3 shrink-0"
        }
      />
      {word}
    </p>
  );
}

export function ReplyBox({
  agentKey,
  title,
  store,
  keyboard,
  hint,
  receipt = false,
  onAnswer,
}: {
  agentKey: string;
  title: string;
  store: ReplyStore;
  keyboard: (take: boolean) => void;
  hint: string;
  receipt?: boolean;
  onAnswer?: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const reply = useReply(store, agentKey);
  const reduceMotion = usePrefersReducedMotion();
  const sending = reply.outgoing?.status === "sending";
  const blank = reply.draft.trim() === "";

  function submit() {
    const { draft, outgoing } = store.get(agentKey);
    if (draft.trim() === "" || outgoing?.status === "sending") return;
    void store.send(agentKey);
    keyboard(false);
    field.current?.blur();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      keyboard(false);
      field.current?.blur();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <motion.div
      layout
      transition={reduceMotion ? INSTANT : OPEN_SPRING}
      className="flex flex-col gap-1.5"
    >
      <label htmlFor={id} className="sr-only">
        {`Reply to ${title}`}
      </label>
      <div className="flex items-end gap-2 rounded-[12px] border border-[#33353C] bg-[#1C1D21] py-1.5 pr-1.5 pl-3">
        <ScrollArea className="min-w-0 flex-1 self-center" style={{ maxHeight: FIELD_MAX }}>
          <textarea
            id={id}
            ref={field}
            rows={1}
            value={reply.draft}
            readOnly={sending}
            aria-busy={sending || undefined}
            placeholder={`Reply to ${title}`}
            onChange={(event) => store.setDraft(agentKey, event.target.value)}
            onPointerDown={() => keyboard(true)}
            onKeyDown={onKeyDown}
            className="block w-full resize-none bg-transparent text-[13px] text-text-1 outline-none [field-sizing:content] placeholder:text-text-3"
          />
        </ScrollArea>
        <Button
          size="icon-sm"
          aria-label={`Send reply to ${title}`}
          disabled={blank || sending}
          onClick={submit}
          className="shrink-0 rounded-full bg-[#E9EAEE] text-[#16171B] hover:bg-[#E9EAEE]/85"
        >
          <ArrowUp aria-hidden="true" />
        </Button>
      </div>
      {receipt && reply.outgoing ? (
        <ReplyReceipt
          outgoing={reply.outgoing}
          onRetry={() => void store.retry(agentKey)}
          onAnswer={onAnswer}
        />
      ) : (
        <p className="m-0 text-[11px] text-text-3">{hint}</p>
      )}
    </motion.div>
  );
}
