import type { ReactNode } from "react";

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div>
        <p className="label mb-3 !text-brand">KeyChord AI / Workspace</p>
        <h1 className="text-4xl leading-none md:text-5xl">{title}</h1>
        {description && <p className="mt-3 max-w-xl text-sm leading-6 text-mutedfg md:text-base">{description}</p>}
      </div>
      {action}
    </div>
  );
}
