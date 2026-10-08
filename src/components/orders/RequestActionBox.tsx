"use client";

import { Button } from "@/components/ui/Button";

/**
 * მყიდველის უფლება ერთ ბლოკში: ახსნა და ღილაკი.
 *
 * ორ გვერდზეა (შეკვეთის პირადი ბმული და `/orders`) და ამიტომაა ცალკე:
 * პირადი გვერდი 6 ოქტომბერს გასწორდა, `/orders` კი ძველ, უფონო ღილაკზე
 * დარჩა, და J6-ის აუდიტმა ზუსტად ეს სხვაობა იპოვა. ერთი კომპონენტი ორ
 * გვერდს ერთმანეთს ვეღარ დააშორებს.
 *
 * ახსნა ღილაკამდეა: მშობელმა ჯერ უნდა წაიკითხოს, რა უფლება აქვს და რა
 * მოხდება, და მხოლოდ მერე დააჭიროს. ღილაკი outline-ია და არა წითელი:
 * ეს მოთხოვნაა და არა წაშლა.
 */
export default function RequestActionBox({
  kind,
  busy = false,
  onClick,
}: {
  kind: "cancel" | "return";
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="mt-1 flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm leading-relaxed text-gray-600">
        {kind === "cancel"
          ? "გადაიფიქრეთ? სანამ მაღაზია ამანათს გააგზავნის, შეკვეთის გაუქმება შეგიძლიათ. თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ."
          : "რამე არ მოგერგოთ? ჩაბარებიდან 14 დღის განმავლობაში ნივთის დაბრუნება შეგიძლიათ."}
      </p>
      <Button
        variant="outline"
        size="sm"
        className="shrink-0 self-start sm:self-auto"
        disabled={busy}
        onClick={onClick}
      >
        {busy ? "იგზავნება" : kind === "cancel" ? "შეკვეთის გაუქმება" : "ნივთის დაბრუნება"}
      </Button>
    </div>
  );
}
