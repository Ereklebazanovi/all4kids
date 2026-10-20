"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import type { CancellationRow } from "@/app/api/admin/orders/cancellations/route";
import { withTimeout } from "@/lib/action";

async function readRequests(user: User): Promise<{ rows: CancellationRow[]; incomplete?: boolean; limited?: boolean }> {
  const token = await user.getIdToken();
  const response = await withTimeout(fetch("/api/admin/orders/cancellations", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  }));
  const data = await response.json();
  if (!response.ok || !Array.isArray(data.rows)) {
    throw new Error("მოთხოვნები ვერ ჩაიტვირთა. სცადეთ ხელახლა.");
  }
  return data;
}

const RequestsContext = createContext<{
  rows: CancellationRow[];
  loading: boolean;
  failed: boolean;
  limited: boolean;
  refresh: () => Promise<void>;
} | null>(null);

/** მენიუ, მიმოხილვა და რიგი ერთ პასუხს იყენებს, დამატებითი წაკითხვების გარეშე. */
export function AdminOrderRequestsProvider({ user, children }: { user: User; children: ReactNode }) {
  const [rows, setRows] = useState<CancellationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [limited, setLimited] = useState(false);

  useEffect(() => {
    let alive = true;
    readRequests(user).then((found) => {
      if (alive) { setRows(found.rows); setFailed(Boolean(found.incomplete)); setLimited(Boolean(found.limited)); }
    }).catch(() => {
      if (alive) setFailed(true);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [user]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const found = await readRequests(user);
      setRows(found.rows);
      setFailed(Boolean(found.incomplete));
      setLimited(Boolean(found.limited));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  return <RequestsContext.Provider value={{ rows, loading, failed, limited, refresh }}>{children}</RequestsContext.Provider>;
}

export function useAdminOrderRequests() {
  const requests = useContext(RequestsContext);
  if (!requests) throw new Error("AdminOrderRequestsProvider is required");
  return requests;
}
