"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getNotifications,
  markShownRead,
  type NotificationCursor,
} from "@/services/notifications";
import PushToggle from "@/components/pwa/PushToggle";
import LoadError from "@/components/ui/LoadError";
import { formatDateTime } from "@/lib/format";
import type { AppNotification } from "@/types";

/**
 * წაუკითხავების ზარი.
 *
 * მრიცხველი `profile.unreadNotifications`-იდან მოდის და არა ცალკე
 * მოთხოვნიდან: პროფილს `AuthContext` ისედაც `onSnapshot`-ით უსმენს, ანუ
 * ციფრი უკვე ღია არხით ჩამოდის, ცოცხლად ახლდება და გვერდის გახსნას
 * არაფერს მატებს. თავად სია მხოლოდ ზარის დაჭერისას იკითხება.
 *
 * ზარი ანგარიშზეა მიბმული (`key`): ერთ ბრაუზერში ანგარიშის შეცვლისას
 * წინა ადამიანის სია ეკრანზე რჩებოდა (j6-account A1). ახალი `key` ზარს
 * თავიდან აწყობს, ძველი ანგარიშის დაგვიანებული პასუხი კი უკვე მოხსნილ
 * კომპონენტს ვეღარ შეეხება.
 */
export default function NotificationBell() {
  const { firebaseUser, isSignedIn } = useAuth();
  if (!isSignedIn || !firebaseUser) return null;
  return <AccountBell key={firebaseUser.uid} />;
}

function AccountBell() {
  const { firebaseUser, profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<AppNotification[] | null>(null);
  const [cursor, setCursor] = useState<NotificationCursor>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const unread = profile?.unreadNotifications ?? 0;

  // გარეთ დაჭერა ხურავს. კლავიატურისთვის Escape.
  useEffect(() => {
    if (!open) return;

    function onPointer(event: MouseEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!firebaseUser) return null;

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (!firebaseUser) return;

    await readNotes();
  }

  async function readNotes() {
    if (!firebaseUser || reading) return;
    setReading(true);
    setError("");
    try {
      const page = await getNotifications(firebaseUser.uid);
      setNotes(page.notes);
      setCursor(page.cursor);
      // ნახვა ნიშნავს „ვნახე", მაგრამ მხოლოდ იმას, რაც მართლა ჩანს
      await markShownRead(firebaseUser.uid, page.notes);
    } catch {
      setError("შეტყობინებები ვერ ჩაიტვირთა ან წაკითხულად ვერ მოინიშნა. სცადეთ ხელახლა.");
    } finally {
      setReading(false);
    }
  }

  /* ძველი წაუკითხავები აქედან ჩანს. მის გარეშე ისინი მრიცხველში სამუდამოდ
     დარჩებოდნენ, რადგან ზარი ყოველთვის მხოლოდ ბოლო ოცს აჩვენებს. */
  async function showMore() {
    if (!firebaseUser || !cursor) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await getNotifications(firebaseUser.uid, cursor);
      setNotes((current) => [...(current ?? []), ...page.notes]);
      setCursor(page.cursor);
      await markShownRead(firebaseUser.uid, page.notes);
    } catch {
      setError("შეტყობინებები ვერ ჩაიტვირთა ან წაკითხულად ვერ მოინიშნა. სცადეთ ხელახლა.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread > 0 ? `შეტყობინებები, ${unread} ახალი` : "შეტყობინებები"}
        aria-expanded={open}
        className="relative flex size-9 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="tnum absolute -top-0.5 -right-0.5 flex min-w-4.5 items-center justify-center rounded-full bg-accent-200 px-1 text-[10px] font-semibold text-accent-900">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
          <p className="label-caps border-b border-gray-200 px-4 py-2.5 text-gray-500">
            შეტყობინებები
          </p>

          {error && <div className="p-4"><LoadError message={error} onRetry={readNotes} busy={reading} /></div>}
          {notes === null && error ? null : notes === null ? (
            <p className="px-4 py-6 text-center text-sm text-gray-500">
              იტვირთება
            </p>
          ) : notes.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-gray-500">
              შეტყობინებები ჯერ არ არის. აქ გამოჩნდება სიახლეები თქვენს შეკვეთებზე.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto">
              {notes.map((note) => {
                const inner = (
                  <>
                    <p className="text-sm font-medium text-gray-900">
                      {note.title}
                    </p>
                    <p className="mt-0.5 text-sm leading-relaxed text-gray-600">
                      {note.body}
                    </p>
                    <p className="tnum mt-1 text-xs text-gray-400">
                      {formatDateTime(note.createdAt)}
                    </p>
                  </>
                );
                return (
                  <li key={note.id} className={note.read ? "" : "bg-secondary-50"}>
                    {note.href ? (
                      <Link
                        href={note.href}
                        onClick={() => setOpen(false)}
                        className="block px-4 py-3 hover:bg-gray-50"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className="px-4 py-3">{inner}</div>
                    )}
                  </li>
                );
              })}
              {cursor && (
                <li>
                  <button
                    type="button"
                    onClick={showMore}
                    disabled={loadingMore}
                    className="w-full px-4 py-3 text-sm font-medium text-secondary-700 hover:bg-gray-50 disabled:text-gray-400"
                  >
                    {loadingMore ? "იტვირთება" : "მეტის ჩვენება"}
                  </button>
                </li>
              )}
            </ul>
          )}

          {/* ჩამრთველი სიის ბოლოშია და არა ცალკე გვერდზე: შეტყობინებებზე
              ადამიანი ზუსტად მაშინ ფიქრობს, როცა ამ სიას ხსნის. */}
          <PushToggle />
        </div>
      )}
    </div>
  );
}
