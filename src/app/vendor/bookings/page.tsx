"use client";

import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getVendorBookings, setBookingStatus } from "@/services/bookings";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import LoadError from "@/components/ui/LoadError";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import type { BookingRequest, BookingStatus } from "@/types";

const statusMeta: Record<
  BookingStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  new: { label: "ახალი", tone: "pending" },
  contacted: { label: "დაკავშირებული", tone: "neutral" },
  completed: { label: "დასრულებული", tone: "success" },
  cancelled: { label: "გაუქმებული", tone: "danger" },
};

/**
 * რომელი ღილაკები ჩანს მოცემულ სტატუსზე.
 *
 * ერთი მკაფიო შემდეგი ნაბიჯი თითო რიგზე: სრული სია ყოველ ჯავშანზე ოთხ
 * ღილაკს ნიშნავდა და ვენდორს არჩევანი კი არა, დაბნეულობა რჩებოდა.
 */
const NEXT_ACTIONS: Record<BookingStatus, BookingStatus[]> = {
  new: ["contacted", "cancelled"],
  contacted: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

const ACTION_LABEL: Record<BookingStatus, string> = {
  new: "ახალი",
  contacted: "დავუკავშირდი",
  completed: "შესრულდა",
  cancelled: "არ შედგა",
};

export default function VendorBookingsPage() {
  const { firebaseUser } = useAuth();
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [failedId, setFailedId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /* „შესრულდა" და „არ შედგა" საბოლოოა: სერვერი ჯავშანს უკან აღარ აბრუნებს,
     მშობელს კი შეტყობინება მაშინვე მიდის. ასეთი ნაბიჯი ერთი შემთხვევითი
     დაჭერით არ უნდა გადიოდეს. „დავუკავშირდი" ფანჯრის გარეშე რჩება: ის
     ჩვეულებრივი, ყოველდღიური ნაბიჯია. */
  const [asking, setAsking] = useState<{ booking: BookingRequest; action: BookingStatus } | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorBookings(firebaseUser.uid)
      .then(setBookings)
      .then(() => setLoadFailed(false))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, [firebaseUser, attempt]);

  async function changeStatus(booking: BookingRequest, next: BookingStatus) {
    setBusyId(booking.id);
    setError("");
    setFailedId(null);
    try {
      await setBookingStatus(booking.id, next);
      setBookings((previous) =>
        previous.map((item) =>
          item.id === booking.id
            ? { ...item, status: next, updatedAt: Date.now() }
            : item
        )
      );
    } catch (caught) {
      setFailedId(booking.id);
      setError(
        caught instanceof Error ? caught.message : "ოპერაცია ვერ შესრულდა"
      );
    } finally {
      setBusyId(null);
    }
  }

  const fresh = bookings.filter((item) => item.status === "new").length;

  return (
    <>
      <PanelHeading
        title="ჯავშნები"
        description="მშობელი კონტაქტს ტოვებს, თქვენ ურეკავთ და თანხას ადგილზე იღებთ. გადახდა საიტზე არ ხდება."
      />

      {fresh > 0 && (
        <div className="mb-5">
          <Notice tone="pending">
            {fresh} ახალი მოთხოვნა ელოდება პასუხს. მშობელი დღეს ელოდება ზარს,
            არა მომავალ კვირას.
          </Notice>
        </div>
      )}

      {error && !failedId && (
        <div className="mb-5">
          <Notice>{error}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadFailed ? <LoadError onRetry={() => setAttempt((value) => value + 1)} /> : bookings.length === 0 ? (
        <EmptyState
          title="ჯავშნები ჯერ არ არის"
          description="როგორც კი მშობელი თქვენს სერვისზე მოთხოვნას დატოვებს, ის აქ გამოჩნდება."
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {bookings.map((booking) => {
            const badge = statusMeta[booking.status];
            const busy = busyId === booking.id;
            const actions = NEXT_ACTIONS[booking.status];
            return (
              <Card
                as="li"
                key={booking.id}
                className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:flex-wrap"
              >
                <div className="w-full min-w-0 break-words sm:w-auto sm:flex-1">
                  <p className="font-medium text-gray-900">
                    {booking.customerName}
                  </p>
                  <p className="text-sm text-gray-500">
                    {booking.serviceName}
                    <span className="text-gray-400">
                      {" · "}
                      {formatDate(booking.createdAt)}
                    </span>
                  </p>
                  {booking.note && (
                    <p className="mt-1.5 text-sm leading-relaxed text-gray-700">
                      {booking.note}
                    </p>
                  )}
                </div>

                {/* ნომერი ბმულია: მობილურზე პანელიდან პირდაპირ დარეკვა
                    სწორედ ის ერთი მოქმედებაა, რისთვისაც ეს გვერდი არსებობს. */}
                <a
                  href={`tel:${booking.customerPhone}`}
                  className="tnum flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50"
                >
                  <Phone size={14} />
                  {booking.customerPhone}
                </a>

                <Badge tone={badge.tone}>{badge.label}</Badge>

                {actions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {actions.map((action) => (
                      <Button
                        key={action}
                        size="sm"
                        variant={action === "cancelled" ? "ghost" : "primary"}
                        disabled={busy}
                        onClick={() =>
                          action === "contacted"
                            ? changeStatus(booking, action)
                            : setAsking({ booking, action })
                        }
                      >
                        {ACTION_LABEL[action]}
                      </Button>
                    ))}
                  </div>
                )}
                {failedId === booking.id && error && <div role="alert" className="w-full"><Notice>{error}</Notice></div>}
              </Card>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={asking !== null}
        title={asking?.action === "cancelled" ? "ჯავშანი არ შედგა?" : "ჯავშანი შესრულდა?"}
        description={
          asking
            ? asking.action === "cancelled"
              ? `„${asking.booking.serviceName}", ${asking.booking.customerName}. ჯავშანი გაუქმებულად მოინიშნება და მშობელს შეტყობინება მიუვა. ამ ნაბიჯს უკან ვეღარ დააბრუნებთ.`
              : `„${asking.booking.serviceName}", ${asking.booking.customerName}. ჯავშანი დასრულებულად მოინიშნება და მშობელს შეტყობინება მიუვა. ამ ნაბიჯს უკან ვეღარ დააბრუნებთ.`
            : undefined
        }
        confirmLabel={asking ? ACTION_LABEL[asking.action] : ""}
        cancelLabel="დახურვა"
        tone={asking?.action === "cancelled" ? "danger" : "primary"}
        onConfirm={() => {
          if (!asking) return;
          const { booking, action } = asking;
          setAsking(null);
          void changeStatus(booking, action);
        }}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
