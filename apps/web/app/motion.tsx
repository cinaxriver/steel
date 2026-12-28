"use client";

import { RiMoonLine, RiSunLine } from "@remixicon/react";
import { MotionConfig, motion, useScroll } from "motion/react";
import type { ReactNode } from "react";

export function Motion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px 0px" }}
      transition={{ duration: 0.5, delay, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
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
      aria-label="switch between light and dark"
      onClick={flip}
      className="flex size-9 cursor-pointer items-center justify-center rounded-full border border-line text-muted hover:text-fg"
    >
      <RiMoonLine className="size-4 dark:hidden" />
      <RiSunLine className="hidden size-4 dark:block" />
    </button>
  );
}
