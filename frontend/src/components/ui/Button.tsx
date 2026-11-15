import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { cn } from "../../lib/cn";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-bold tracking-tight transition duration-200 disabled:pointer-events-none disabled:opacity-40";
const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-xs",
  md: "h-11 px-5 text-sm",
  lg: "h-14 px-7 text-base",
};
const variants: Record<Variant, string> = {
  primary: "bg-brand text-brand-ink hover:bg-brand-soft",
  secondary: "border border-white/15 bg-white/[.04] text-fg hover:border-brand/50 hover:bg-brand/10",
  ghost: "text-mutedfg hover:bg-white/[.05] hover:text-fg",
};

type Extra = { variant?: Variant; size?: Size };

export function Button({ variant = "primary", size = "md", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & Extra) {
  return <button className={cn(base, sizes[size], variants[variant], className)} {...props} />;
}

export function ButtonLink({ variant = "primary", size = "md", className, ...props }: LinkProps & Extra) {
  return <Link className={cn(base, sizes[size], variants[variant], className)} {...props} />;
}
