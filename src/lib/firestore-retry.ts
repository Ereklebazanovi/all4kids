import { disableNetwork, enableNetwork } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";

let reconnecting: Promise<void> | null = null;

/** ხელახალი ცდა ძველი კავშირის დაყოვნებას აღარ ელოდება. */
export function reconnectFirestore(): Promise<void> {
  if (!reconnecting) {
    reconnecting = (async () => {
      await disableNetwork(db);
      await enableNetwork(db);
    })().finally(() => { reconnecting = null; });
  }
  return reconnecting;
}
