import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry";

/* მყიდველის ბრაუზერის თვალყური, ჰიდრაციამდე. პარამეტრები და პირადი
   მონაცემების დაფარვა `lib/sentry.ts`-შია, სერვერთან საერთო. */
Sentry.init(sentryOptions());

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
