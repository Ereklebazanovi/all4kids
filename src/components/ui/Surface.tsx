import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** გვერდის ჰორიზონტალური საზღვრები. ერთი და იგივე ყველგან. */
export function Container({
  children,
  size = "wide",
  className,
}: {
  children: ReactNode;
  size?: "wide" | "narrow" | "form";
  className?: string;
}) {
  const width = {
    wide: "max-w-6xl",
    narrow: "max-w-4xl",
    form: "max-w-md",
  }[size];
  return (
    <div className={cn("mx-auto w-full px-4 sm:px-6", width, className)}>
      {children}
    </div>
  );
}

export function Card({
  id,
  children,
  className,
  as: Tag = "div",
}: {
  id?: string;
  children: ReactNode;
  className?: string;
  as?: "div" | "li" | "section";
}) {
  return (
    <Tag
      id={id}
      className={cn(
        "rounded-lg border border-gray-200 bg-white shadow-xs",
        className
      )}
    >
      {children}
    </Tag>
  );
}

/* ტონები მდგომარეობის სახელებია და არა ფერების: ბეჯი ამბობს „რა ხდება",
   ხოლო რომელი ფერით იტყვის ამას, დიზაინ-სისტემის საქმეა.

   `leaf` ერთადერთი გამონაკლისია და განზრახ: ის მდგომარეობა არ არის, არამედ
   „ეს კატეგორიაა და არა სტატუსი". საჭირო გახდა დაფაზე, სადაც „ჩუქება"
   განცხადების **ტიპია** და არა შედეგი, მაგრამ `success`-ით იწერებოდა, ანუ
   სემანტიკური მწვანე დეკორაციად იყო ნასესხები. სხვა ადგილას მდგომარეობის
   აღსანიშნად არ გამოდგება: მწვანე ბეჯი ორ სხვადასხვა რამეს რომ ნიშნავდეს,
   არცერთს აღარ დაუჯერებდნენ. */
type Tone = "neutral" | "pending" | "success" | "danger" | "info" | "leaf";

const tones: Record<Tone, string> = {
  neutral: "bg-gray-100 text-gray-700",
  pending: "bg-accent-100 text-accent-800",
  success: "bg-mint-100 text-mint-700",
  danger: "bg-sale-100 text-sale-800",
  info: "bg-secondary-100 text-secondary-800",
  leaf: "bg-leaf-100 text-leaf-800",
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

/** ინფორმაციული შეტყობინება ფორმებში და გვერდებზე */
export function Notice({
  children,
  tone = "danger",
}: {
  children: ReactNode;
  tone?: "danger" | "success" | "pending" | "info";
}) {
  const styles = {
    danger: "border-sale-200 bg-sale-50 text-sale-800",
    success: "border-mint-200 bg-mint-50 text-mint-700",
    pending: "border-accent-200 bg-accent-50 text-accent-800",
    info: "border-secondary-200 bg-secondary-50 text-secondary-800",
  }[tone];

  return (
    <p className={cn("rounded-md border px-3 py-2 text-sm", styles)} role="status">
      {children}
    </p>
  );
}

export function EmptyState({
  title,
  description,
  action,
  art,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  /**
   * არჩევითი ილუსტრაცია. ივსება მხოლოდ მაშინ, როცა განწყობა ემთხვევა:
   * მოხტუნავე ბავშვი წარწერაზე „შედეგი ვერ მოიძებნა" მომხმარებელს დასცინის.
   */
  art?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-gray-300 bg-white/60 px-6 py-14 text-center">
      {art}
      {/* სათაური `h2`-ია და არა აბზაცი: ცარიელი მდგომარეობა გვერდის
          სექციაა და ეკრანის წამკითხველი მას სწორედ სათაურით პოულობს.
          `h1` განზრახ არა, რადგან გვერდს თავისი სათაური ისედაც აქვს. */}
      <h2 className="font-display text-lg font-semibold text-gray-800">{title}</h2>
      {description && (
        <p className="max-w-sm text-sm text-gray-600">{description}</p>
      )}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-gray-200/70", className)} />;
}

/** სექციის სათაური არჩევით ბმულთან ერთად */
export function SectionHeading({
  title,
  action,
  id,
}: {
  title: string;
  action?: ReactNode;
  /** ღუზა, რომ სხვა ეკრანიდან პირდაპირ ამ სექციაზე ჩამოსვლა შეიძლებოდეს */
  id?: string;
}) {
  return (
    <div
      id={id}
      className="flex items-end justify-between gap-4 border-b border-gray-200 pb-3 scroll-mt-24"
    >
      <h2 className="font-display text-xl font-semibold text-gray-900">{title}</h2>
      {action}
    </div>
  );
}
