import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 " +
  "transition-colors placeholder:text-gray-400 " +
  "hover:border-gray-400 focus:border-secondary-500 focus:outline-none " +
  "focus:ring-2 focus:ring-secondary-500/20 disabled:bg-gray-100";

export function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  /**
   * შეცდომა მინიშნების ადგილას და არა მის გვერდით.
   *
   * ორივე ერთად ნიშნავს, რომ მომხმარებელი ორ წინადადებას კითხულობს მაშინ,
   * როცა ერთი პრობლემა აქვს. სანამ ველი სწორია, მინიშნება ეხმარება, როცა
   * ტყდება, მისი ადგილი შეცდომას გადაეცემა.
   */
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-800">
        {label}
        {required && <span className="ml-0.5 text-primary-500">*</span>}
      </span>
      {children}
      {error ? (
        <span className="text-xs font-medium text-sale-700">{error}</span>
      ) : (
        hint && <span className="text-xs text-gray-500">{hint}</span>
      )}
    </label>
  );
}

/* რიცხვის ველზე თაგვის ბორბლის დაცვა აქ არ არის განზრახ: ის
   `NumberWheelGuard`-შია, ერთ გლობალურ მსმენელად. მიზეზი ისაა, რომ ასეთი
   ველი ყველგან ამ კომპონენტიდან არ მოდის: კატალოგის ფასის ფილტრი
   სერვერული კომპონენტია და ჩვეულებრივ `<input>`-ს ხატავს, ანუ აქ
   დაწერილი გასწორება მას ვერ დაიჭერდა. */
export function Input({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, className)} {...rest} />;
}

/**
 * თანხმობის ველი.
 *
 * წარწერა `ReactNode`-ია და არა სტრიქონი, რადგან თანხმობის ტექსტში
 * თითქმის ყოველთვის ბმულია, ბმული კი დასაწკაპუნებელი უნდა იყოს ისე, რომ
 * თავად ჩექბოქსი არ ჩაირთოს.
 */
export function Checkbox({
  className,
  children,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex items-start gap-2.5 text-sm leading-relaxed text-gray-700">
      <input
        type="checkbox"
        className={cn(
          "mt-0.5 size-4 shrink-0 cursor-pointer rounded border-gray-300",
          "accent-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2",
          className
        )}
        {...rest}
      />
      <span>{children}</span>
    </label>
  );
}

export function Textarea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, "resize-y", className)} {...rest} />;
}

export function Select({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, "appearance-none pr-8", className)} {...rest}>
      {children}
    </select>
  );
}
