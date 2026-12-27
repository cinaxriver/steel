import { Button as Base } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";

const style = cva(
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-fg px-4 text-sm text-canvas transition hover:opacity-85 active:scale-[0.98] [&_svg]:size-4",
);

export function Button(props: Omit<ComponentProps<typeof Base>, "className">) {
  return <Base className={style()} {...props} />;
}
