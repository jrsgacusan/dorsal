import type { ReactNode } from "react";
import { splitQuestion } from "@/lib/question";

export function MessagePreview({
  id,
  text,
  needsYou,
  clamp,
  className,
  children,
}: {
  id?: string;
  text: string;
  needsYou: boolean;
  clamp: string;
  className: string;
  children?: ReactNode;
}) {
  const split = needsYou ? splitQuestion(text) : null;
  if (!split) {
    return (
      <p id={id} className={`${clamp} ${className}`}>
        {text}
        {children}
      </p>
    );
  }
  return (
    <p id={id} className={className}>
      {split.context && (
        <>
          <span className="line-clamp-1 block">{split.context}</span>{" "}
        </>
      )}
      <span className="block">{split.question}</span>
      {children}
    </p>
  );
}
