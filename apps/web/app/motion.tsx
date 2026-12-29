"use client";

import { RiMoonLine, RiSunLine } from "@remixicon/react";
import { MotionConfig, motion, useScroll } from "motion/react";
import type { ReactNode } from "react";

export function Motion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function Progress() {
  const { scrollYProgress } = useScroll();
  return (
    <motion.div
      aria-hidden
      className="fixed inset-x-0 top-0 z-20 h-0.5 origin-left bg-fg"
      style={{ scaleX: scrollYProgress }}
    />
  );
}

export function Theme() {
  function flip() {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    localStorage.theme = next;
  }
  return (
    <button
      aria-label="Switch between light and dark"
      onClick={flip}
      className="flex size-9 cursor-pointer items-center justify-center rounded-full border border-line text-muted hover:text-fg"
    >
      <RiMoonLine className="size-4 dark:hidden" />
      <RiSunLine className="hidden size-4 dark:block" />
    </button>
  );
}
