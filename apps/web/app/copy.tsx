"use client";

import { Button } from "@repo/ui/button";
import { useState } from "react";

export function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      quiet
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2_000);
      }}
    >
      {done ? "Copied" : "Copy"}
    </Button>
  );
}
