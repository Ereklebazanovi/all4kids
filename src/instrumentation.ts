import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry";

/* სერვერის თვალყური: Node და edge ერთი პარამეტრებით (იხ. `lib/sentry.ts`).
   `register` ერთხელ ეშვება, სერვერის ყოველ ახალ ეგზემპლარზე. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(sentryOptions());
  }
}

/* Route Handler-ის, სერვერული კომპონენტის ან proxy-ის დაუჭერელი შეცდომა.
   ჩვენი კოდი ცნობილ შეცდომებს თავად იჭერს და ადამიანს პასუხობს, ანუ აქ
   მხოლოდ ის მოდის, რაც მართლა მოულოდნელია. */
export const onRequestError = Sentry.captureRequestError;
