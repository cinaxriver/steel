"use client";

import { Button } from "@repo/ui/button";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-5 py-24 text-sm">
      <p className="text-muted">the stellar testnet did not answer.</p>
      <Button onClick={reset}>try again</Button>
    </main>
  );
}
