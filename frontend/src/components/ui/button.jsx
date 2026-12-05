import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const variants = cva("inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50", {
  variants: { variant: { default: "bg-primary text-white hover:bg-primary/85", outline: "border border-border bg-card hover:bg-muted" } },
  defaultVariants: { variant: "default" },
});

export function Button({ className, variant, ...props }) {
  return <button className={cn(variants({ variant }), className)} {...props} />;
}
