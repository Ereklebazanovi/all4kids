import { Star } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * ვარსკვლავები რიცხვისთვის.
 *
 * ნახევარ ვარსკვლავს არ ვხატავთ: 4.3 და 4.4 ერთნაირად გამოიყურება, ხოლო
 * ზუსტი რიცხვი გვერდითვე წერია და მასზე უფრო ზუსტს ხატვა ვერ იტყვის.
 * მრგვალდება ახლო მთელამდე, ანუ ოთხი ივსება 4.5-იდან და არა 4.1-იდან.
 */
export default function Stars({
  value,
  size = 14,
  className,
}: {
  value: number;
  size?: number;
  className?: string;
}) {
  const filled = Math.round(value);

  return (
    <span
      className={cn("inline-flex items-center gap-0.5", className)}
      aria-label={`${value} ვარსკვლავი ხუთიდან`}
    >
      {[1, 2, 3, 4, 5].map((step) => (
        <Star
          key={step}
          size={size}
          aria-hidden
          className={
            step <= filled
              ? "fill-accent-400 text-accent-400"
              : "text-gray-300"
          }
        />
      ))}
    </span>
  );
}
