"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getVendorReviews } from "@/services/reviews";
import LoadError from "@/components/ui/LoadError";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import Stars from "@/components/reviews/Stars";
import { Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import type { Review } from "@/types";

/** რამდენ ვარსკვლავს ქვემოთ ითვლება შეფასება საყურადღებოდ */
const LOW_RATING = 3;

export default function VendorReviewsPage() {
  const { firebaseUser } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorReviews(firebaseUser.uid)
      .then(setReviews)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  /* საშუალო აქ ითვლება და არა ბაზიდან მოდის: ბაზაში ის თითო ნივთზეა, აქ კი
     მთელი მაღაზიის სურათი გვჭირდება. ფანჯარა შემოსაზღვრულია, ანუ ეს
     „ბოლო შეფასებების საშუალოა" და არა სამუდამო რიცხვი. */
  const summary = useMemo(() => {
    if (reviews.length === 0) return { avg: 0, low: 0 };
    const sum = reviews.reduce((total, item) => total + item.rating, 0);
    return {
      avg: Math.round((sum / reviews.length) * 10) / 10,
      low: reviews.filter((item) => item.rating < LOW_RATING).length,
    };
  }, [reviews]);

  return (
    <>
      <PanelHeading
        title="შეფასებები"
        description="შეფასების დატოვება მხოლოდ იმას შეუძლია, ვისაც შეკვეთა ჩაბარდა ან სერვისი შესრულდა. თუ ტექსტი წესებს არღვევს, მოგვწერეთ."
      />

      {loading ? (
        <Skeleton className="h-48" />
      ) : failed ? <LoadError onRetry={() => window.location.reload()} /> : reviews.length === 0 ? (
        <EmptyState
          title="შეფასებები ჯერ არ არის"
          description="პირველი შეფასება მაშინ გამოჩნდება, როცა მყიდველი შეკვეთის ჩაბარების შემდეგ შეფასებას დატოვებს."
        />
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <StatTile label="შეფასება" value={String(reviews.length)} />
            <StatTile label="საშუალო" value={String(summary.avg)} />
            {/* დაბალი შეფასება ცალკე ციფრია: სწორედ ის არის ის, რასაც
                ვენდორმა უნდა უპასუხოს, და სიაში ის ადვილად იკარგება. */}
            <StatTile
              label={`${LOW_RATING} ვარსკვლავზე ნაკლები`}
              value={String(summary.low)}
              tone={summary.low > 0 ? "warning" : "neutral"}
            />
          </div>

          <ul className="flex flex-col gap-2.5">
            {reviews.map((review) => (
              <Card key={review.id} as="li" className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-gray-900">
                    {review.targetName || "წაშლილი ნივთი"}
                  </p>
                  <Stars value={review.rating} />
                </div>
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
                {review.comment && (
                  <p className="text-sm leading-relaxed whitespace-pre-line text-gray-700">
                    {review.comment}
                  </p>
                )}
              </Card>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
