import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

const tones = {
  neutral: "border-line text-mutedfg",
  ok: "border-brand/40 bg-brand/10 text-brand",
  warn: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  bad: "border-danger/40 bg-danger/10 text-danger",
};

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-wider", tones[tone])}>
      {children}
    </span>
  );
}
