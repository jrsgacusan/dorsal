import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

type ChatMarkdownProps = { text: string; onLink: (url: string) => void };

function componentsFor(onLink: (url: string) => void): Components {
  return {
    a: ({ href, children }) => (
      <a
        href={href}
        className="text-focus underline-offset-2 hover:underline"
        onClick={(event) => {
          event.preventDefault();
          if (href) onLink(href);
        }}
      >
        {children}
      </a>
    ),
    code: ({ children }) => (
      <code className="rounded-[5px] bg-[#2A2B31] px-[5px] py-px font-mono text-[12px] text-[#E6E6EA]">
        {children}
      </code>
    ),
    pre: ({ children }) => (
      <pre className="m-0 block rounded-lg bg-[#1C1D21] p-2.5 font-mono text-[12px] break-words whitespace-pre-wrap [&_code]:bg-transparent [&_code]:p-0">
        {children}
      </pre>
    ),
    ul: ({ children }) => (
      <ul className="m-0 flex list-disc flex-col gap-1 pl-[18px] marker:text-[#9396A0]">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-[18px] marker:text-[#9396A0]">
        {children}
      </ol>
    ),
    p: ({ children }) => <p className="m-0 text-[13px] leading-[19px]">{children}</p>,
  };
}

export function ChatMarkdown({ text, onLink }: ChatMarkdownProps) {
  return (
    <div className="flex flex-col gap-1.5 text-[13px] leading-[19px] select-text">
      <Markdown remarkPlugins={[remarkGfm]} components={componentsFor(onLink)}>
        {text}
      </Markdown>
    </div>
  );
}
