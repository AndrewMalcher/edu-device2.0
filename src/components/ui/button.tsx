import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";
const variants = cva(
  "inline-flex items-center justify-center rounded-lg gap-2 font-medium transition-colors",
  {
    variants: {
      variant: {
        primary: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-3",
        outline: "border border-line bg-card hover:bg-soft py-3 px-4",
        icon: "size-9 hover:bg-soft text-muted",
      },
    },
  },
);
export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "outline" | "icon" }) {
  return (
    <button className={twMerge(variants({ variant }), className)} {...props} />
  );
}
