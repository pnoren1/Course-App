"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders lesson Markdown content.
 * Raw HTML is NOT rendered (no rehype-raw), so content is safe without a sanitizer.
 * The whole block is RTL (not dir="auto"): with auto, a Hebrew line that starts with an English word
 * (e.g. "AWS מציעה...") would flip to LTR. Inline English is laid out correctly by the bidi algorithm;
 * code (inline and blocks) stays LTR.
 */
const components: Components = {
  h1: ({ children }) => <h2 className="text-xl font-bold text-slate-900 mt-6 mb-3 first:mt-0">{children}</h2>,
  h2: ({ children }) => <h3 className="text-lg font-semibold text-slate-900 mt-5 mb-2 first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="text-base font-semibold text-slate-900 mt-4 mb-2 first:mt-0">{children}</h4>,
  h4: ({ children }) => <h5 className="text-sm font-semibold text-slate-900 mt-3 mb-1 first:mt-0">{children}</h5>,
  p: ({ children }) => <p className="my-3 leading-7">{children}</p>,
  ul: ({ children }) => <ul className="my-3 ps-6 list-disc space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="my-3 ps-6 list-decimal space-y-1">{children}</ol>,
  li: ({ children }) => <li className="leading-7">{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-700 underline underline-offset-2 hover:text-blue-900"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-s-4 border-amber-300 bg-amber-50 rounded-e-lg px-4 py-2 text-slate-800">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-6 border-slate-200" />,
  pre: ({ children }) => (
    <pre dir="ltr" className="my-4 overflow-x-auto rounded-lg bg-slate-900 text-slate-100 p-4 text-sm text-left">
      {children}
    </pre>
  ),
  code: ({ className, children }) => {
    // Fenced code blocks get a language-* class (or are wrapped by <pre>); inline code is styled separately
    const isBlock = /language-/.test(className || "") || String(children).includes("\n");
    if (isBlock) {
      return <code dir="ltr" className={`font-mono ${className || ""}`}>{children}</code>;
    }
    return (
      <code dir="ltr" className="font-mono text-[0.85em] bg-slate-100 border border-slate-200 rounded px-1 py-0.5">
        {children}
      </code>
    );
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="min-w-full border border-slate-200 text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-50">{children}</thead>,
  th: ({ children }) => <th className="border border-slate-200 px-3 py-2 text-start font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-slate-200 px-3 py-2 align-top">{children}</td>,
  img: ({ src, alt }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={typeof src === "string" ? src : undefined} alt={alt || ""} loading="lazy" className="my-4 max-w-full rounded-lg border border-slate-200" />
  ),
};

export default function MarkdownContent({ content, className = "" }: { content: string; className?: string }) {
  return (
    <div dir="rtl" className={`text-sm text-slate-700 ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
