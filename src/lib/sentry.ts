import type { BrowserOptions, Event } from "@sentry/nextjs";

/* ==========================================================================
   Sentry: შეცდომების თვალყური, სერვერზეც და მყიდველის ბრაუზერშიც.

   ერთი ფაილი სამივე გარემოსთვის (ბრაუზერი, Node, edge), რომ პარამეტრები და,
   რაც მთავარია, პირადი მონაცემების დაფარვა ერთმანეთს არ დაშორდეს.

   **რაც Sentry-მდე არ უნდა მივიდეს:**
   - მყიდველის ტელეფონი, ელფოსტა, მისამართი, IP. Sentry-ის მე-11 ვერსიაში
     `sendDefaultPii` აღარ არის, მის ნაცვლად `dataCollection`, და მისი
     ნაგულისხმევი ბევრს აგროვებს: cookie-ები, ჰედერები, მოთხოვნის შიგთავსი
     და, რაც ყველაზე სახიფათოა, `stackFrameVariables`, ანუ სერვერის
     ცვლადების მნიშვნელობები შეცდომის მომენტში (შეკვეთის გაფორმებისას ეს
     ტელეფონი და მისამართია). ყველაფერი ეს ქვემოთ გამორთულია, `scrub` კი
     მეორე ფენაა ტექსტებისთვის;
   - შეკვეთის პირადი ბმულის კოდი (`/o/{code}`): ის შეკვეთის გასაღებია, და
     ვისაც ხელში აქვს, გაუქმებას და დაბრუნებას ითხოვს;
   - პაროლის აღდგენის `oobCode` (`/reset-password?oobCode=...`): ერთჯერადი,
     მაგრამ ცოცხალი გასაღები ანგარიშზე.
   ამიტომ ყოველ მისამართს query ეჭრება და `/o/` კოდი იცვლება, სანამ
   მოვლენა ბრაუზერიდან ან სერვერიდან გავა.

   ლოკალურად და ტესტებზე Sentry გამორთულია: DSN მხოლოდ Vercel-შია
   (Sentry-ს ინტეგრაციამ ჩაწერა), `.env.local`-ში კი არ არის, ანუ e2e-ის
   ასობით განზრახ შეცდომა რეპორტებს არ აავსებს.
   ========================================================================== */

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// ქართული მობილური, ქვეყნის კოდით ან მის გარეშე, ჰარებით ან უამისოდ
const PHONE = /(\+?995[\s-]?)?5\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2}/g;

/** ტექსტიდან ელფოსტა და ტელეფონი ქრება */
export function scrub(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

/** მისამართს query ეჭრება, შეკვეთის პირადი კოდი კი იცვლება */
export function scrubUrl(url: string): string {
  const [path] = url.split(/[?#]/);
  return path.replace(/\/o\/[^/]+/, "/o/[code]");
}

type Breadcrumb = Parameters<NonNullable<BrowserOptions["beforeBreadcrumb"]>>[0];

function cleanEvent<T extends Event>(event: T): T {
  delete event.user;
  if (event.request) {
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.data;
    /* ზარის ჰედერებში ავტორიზაციის ტოკენია. მხოლოდ ბრაუზერის სახელი რჩება,
       ის შეცდომის გამეორებას სჭირდება. */
    const agent = event.request.headers?.["user-agent"] ?? event.request.headers?.["User-Agent"];
    event.request.headers = agent ? { "user-agent": agent } : {};
  }
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  if (event.message) event.message = scrub(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrub(exception.value);
  }
  return event;
}

function cleanBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  if (crumb.message) crumb.message = scrub(crumb.message);
  const data = crumb.data as Record<string, unknown> | undefined;
  if (data) {
    for (const key of ["url", "from", "to"]) {
      if (typeof data[key] === "string") data[key] = scrubUrl(data[key] as string);
    }
  }
  return crumb;
}

/** საერთო პარამეტრები სამივე გარემოსთვის */
export function sentryOptions(): BrowserOptions {
  return {
    dsn: DSN,
    enabled: Boolean(DSN) && process.env.NODE_ENV === "production",
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? "production",
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
    /* სიჩქარის გაზომვა მხოლოდ ნიმუშად: უფასო ლიმიტი შეცდომებს უნდა
       მოხმარდეს. ეკრანის ჩანაწერი (Replay) განზრახ არ ირთვება: ის მყიდველის
       ეკრანს იწერს, ფორმებით და მისამართებით. */
    tracesSampleRate: 0.05,
    beforeSend: (event) => cleanEvent(event),
    beforeSendTransaction: (event) => cleanEvent(event),
    beforeBreadcrumb: (crumb) => cleanBreadcrumb(crumb),
  };
}
