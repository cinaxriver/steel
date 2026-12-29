import { Button as Base } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";

const style = cva(
  "inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-center text-sm font-medium transition hover:opacity-85 active:scale-[0.98] disabled:cursor-default disabled:opacity-40 [&_svg]:size-4",
  {
    variants: {
      quiet: { true: "border border-line text-fg", false: "bg-fg text-canvas" },
    },
    defaultVariants: { quiet: false },
  },
);

export function Button({
  quiet,
  ...props
}: Omit<ComponentProps<typeof Base>, "className"> & { quiet?: boolean }) {
  return <Base className={style({ quiet })} {...props} />;
}
