import Stars from "@/components/reviews/Stars";
import { formatDate } from "@/lib/format";
import type { Review } from "@/types";

/**
 * შეფასებების სია ნივთის გვერდზე.
 *
 * ცარიელი მდგომარეობა განზრახ არ ამბობს „შეფასება არ არის": ეს ნივთის
 * ბრალად იკითხება. აქ ის ფაქტია, რომ ჯერ არავის უყიდია და შეუფასებია,
 * ხოლო წესი, თუ ვის შეუძლია დაწერა, აქვე წერია: ის ამ სიის ღირებულებას
 * ხსნის.
 */
export default function ReviewList({
  reviews,
  ratingAvg,
  ratingCount,
  targetType = "product",
}: {
  reviews: Review[];
  ratingAvg: number;
  ratingCount: number;
  /** მხოლოდ ცარიელი მდგომარეობის ტექსტს ცვლის: ნივთი ბარდება, სერვისი სრულდება */
  targetType?: "product" | "service";
}) {
  return (
    <section className="flex flex-col gap-4 border-t border-gray-200 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold text-gray-900">
          შეფასებები
        </h2>
        {ratingCount > 0 && (
          <p className="flex items-center gap-2 text-sm text-gray-600">
            <Stars value={ratingAvg} />
            <span className="tnum font-medium text-gray-900">{ratingAvg}</span>
            <span className="tnum text-gray-500">({ratingCount})</span>
          </p>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="text-sm leading-relaxed text-gray-600">
          შეფასება ჯერ არავის დაუწერია. დაწერა მხოლოდ იმას შეუძლია,{" "}
          {targetType === "service"
            ? "ვისთვისაც სერვისი შესრულდა"
            : "ვისაც შეკვეთა ჩაბარდა"}
          , ამიტომ აქ დაწერილი ყოველი სიტყვა ნამდვილი შესყიდვიდან მოდის.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="flex flex-col gap-1.5 border-b border-gray-100 pb-4 last:border-0 last:pb-0"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Stars value={review.rating} size={13} />
                <span className="text-sm font-medium text-gray-900">
                  {review.authorName}
                </span>
                <span className="tnum text-xs text-gray-400">
                  {formatDate(review.createdAt)}
                </span>
              </div>
              {review.comment && (
                <p className="text-sm leading-relaxed whitespace-pre-line text-gray-700">
                  {review.comment}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
