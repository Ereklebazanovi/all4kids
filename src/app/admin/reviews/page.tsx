"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteReview, getRecentReviews } from "@/services/reviews";
import { PanelHeading } from "@/components/panel/PanelShell";
import Stars from "@/components/reviews/Stars";
import LoadError from "@/components/ui/LoadError";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import type { Review } from "@/types";

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  /* რომელი შეფასება ელოდება წაშლის დადასტურებას */
  const [deleting, setDeleting] = useState<Review | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    getRecentReviews()
      .then(setReviews)
      .then(() => setLoadFailed(false))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, [attempt]);

  async function handleDelete(review: Review) {
    setBusyId(review.id);
    setError("");
    try {
      await deleteReview(review.id);
      setReviews((previous) => previous.filter((item) => item.id !== review.id));
      setDeleting(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "წაშლა ვერ მოხერხდა");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PanelHeading
        title="შეფასებები"
        description="ყალბი შეფასება აქ არ იქნება: დაწერა მხოლოდ ჩაბარებული შეკვეთის შემდეგ შეიძლება. წასაშლელია მხოლოდ ის, რაც წესებს არღვევს."
      />

      {error && (
        <div className="mb-5">
          <Notice>{error}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadFailed ? <LoadError onRetry={() => setAttempt((value) => value + 1)} /> : reviews.length === 0 ? (
        <EmptyState
          title="შეფასებები ჯერ არ არის"
          description="პირველი შეფასება მაშინ გამოჩნდება, როცა მყიდველი ჩაბარებულ შეკვეთას შეაფასებს."
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {reviews.map((review) => (
            <Card key={review.id} as="li" className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900">
                    {review.targetName || "წაშლილი ნივთი"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {review.authorName}
                    <span className="tnum text-gray-400">
                      {" · "}
                      {formatDate(review.createdAt)}
                    </span>
                    <span className="text-gray-400">
                      {" · "}
                      {review.targetType === "service" ? "სერვისი" : "პროდუქტი"}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Stars value={review.rating} />
                  <button
                    onClick={() => { setError(""); setDeleting(review); }}
                    disabled={busyId === review.id}
                    aria-label="შეფასების წაშლა"
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-sale-50 hover:text-sale-600 disabled:text-gray-300"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              {review.comment && (
                <p className="text-sm leading-relaxed whitespace-pre-line text-gray-700">
                  {review.comment}
                </p>
              )}
            </Card>
          ))}
        </ul>
      )}

      {/* შეფასების წაშლა უკან არ იხსნება და ეს პირდაპირ წერია.

          ეს მოდერაციის ინსტრუმენტია და არა დასუფთავებისა: წაშლილი
          შეფასება მყიდველის ნაწერია და მისი უკვალოდ გაქრობა დავის
          საგანია. ამიტომ ფანჯარა ორივეს ამბობს: საშუალო გადაითვლება
          და აღდგენა შეუძლებელია. */}
      <ConfirmDialog
        open={deleting !== null}
        title="შეფასების წაშლა"
        description={
          deleting
            ? `ნივთზე „${deleting.targetName || "უსახელო"}" დატოვებული შეფასება სამუდამოდ ქრება და აღდგენა შეუძლებელია. საშუალო შეფასება მაშინვე გადაითვლება.`
            : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === deleting?.id}
        error={deleting ? error : undefined}
        onConfirm={() => deleting && handleDelete(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
