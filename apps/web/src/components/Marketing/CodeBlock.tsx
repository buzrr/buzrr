"use client";

import { useState } from "react";
import { LuCheck, LuCopy } from "react-icons/lu";

/** A code snippet with a copy button (setup commands, config, URLs). */
export default function CodeBlock({
  code,
  label,
}: {
  code: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (permissions, http): the text stays selectable.
    }
  }

  return (
    <div className="relative mt-3 rounded-xl bg-dark text-off-white">
      {label && (
        <p className="px-4 pt-3 text-xs font-bold text-gray">{label}</p>
      )}
      <pre className="overflow-x-auto p-4 pr-14 text-sm">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? "Copied" : "Copy to clipboard"}
        className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
      >
        {copied ? <LuCheck size={16} /> : <LuCopy size={16} />}
      </button>
    </div>
  );
}
