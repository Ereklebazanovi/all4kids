"use client";

import { Button } from "./Button";
import { Notice } from "./Surface";
import { useState } from "react";
import { reconnectFirestore } from "@/lib/firestore-retry";

export default function LoadError({
  message = "მონაცემები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.",
  onRetry,
  busy = false,
  reconnect = true,
}: {
  message?: string;
  onRetry: () => void | Promise<void>;
  busy?: boolean;
  reconnect?: boolean;
}) {
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    if (busy || retrying) return;
    setRetrying(true);
    try {
      if (reconnect) await reconnectFirestore();
      await onRetry();
    } catch {
      // შეცდომა ადგილზე რჩება, ხელახალი ცდა კვლავ ხელმისაწვდომია.
    } finally { setRetrying(false); }
  }
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <Notice>{message}</Notice>
      <Button variant="outline" size="sm" onClick={retry} disabled={busy || retrying}>
        {busy || retrying ? "იტვირთება" : "ხელახლა ცდა"}
      </Button>
    </div>
  );
}
