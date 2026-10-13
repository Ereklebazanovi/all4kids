"use client";

import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { submitReview } from "@/services/reviews";
import { Button } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";

/**
 * შეფასების ფორმა.
 *
 * ღილაკის ჩვენება უფლების შემოწმებას არ ცვლის: ის მხოლოდ იქ ჩნდება, სადაც
 * უფლება არსებობს, მაგრამ ნამდვილი ბარიერი სერვერზეა. ეს ორმაგი შემოწმება
 * არ არის, ეს ორი სხვადასხვა საქმეა: ერთი ინტერფეისს ალაგებს, მეორე
 * მონაცემს იცავს.
 */
export default function ReviewForm({
  targetType,
  targetId,
  sourceId,
  targetName,
  onDone,
  onCancel,
}: {
  targetType: "product" | "service";
  targetId: string;
  /** შეკვეთის id პროდუქტზე, ჯავშნის id სერვისზე */
  sourceId: string;
  targetName: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (rating < 1) {
      setError("მონიშნეთ ვარსკვლავები. კომენტარი არჩევითია, შეფასება კი სავალდებულო.");
      return;
    }

    setSending(true);
    try {
      await submitReview({
        targetType,
        targetId,
        sourceId,
        rating,
        comment: comment.trim() || undefined,
      });
      onDone();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "შეფასების გაგზავნა ვერ მოხერხდა"
      );
      setSending(false);
    }
  }

  const shown = hover || rating;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4"
    >
      <p className="text-sm font-medium text-gray-900">
        როგორ შეაფასებთ: {targetName}
      </p>

      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((step) => (
          <button
            key={step}
            type="button"
            onClick={() => setRating(step)}
            onMouseEnter={() => setHover(step)}
            aria-label={`${step} ვარსკვლავი`}
            aria-pressed={rating === step}
            className="p-0.5 transition-transform hover:scale-110"
          >
            <Star
              size={26}
              className={cn(
                step <= shown
                  ? "fill-accent-400 text-accent-400"
                  : "text-gray-300"
              )}
            />
          </button>
        ))}
      </div>

      <Field label="კომენტარი" hint="არჩევითი. რა მოგეწონათ და რა არა">
        <Textarea
          rows={3}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={1000}
        />
      </Field>

      {error && <Notice>{error}</Notice>}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={sending}>
          {sending ? "იგზავნება" : "შეფასების გაგზავნა"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={sending}>
          გაუქმება
        </Button>
      </div>
    </form>
  );
}
