import "server-only";

import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { adminUids, notify, type NotifyEntry } from "@/lib/server/notify";
import { ensureOrderLink } from "@/lib/server/order-links";
import { buyerLink, orderNoticeTitle, shopNameForNotice } from "@/lib/server/orders";
import { COMPANY } from "@/content/legal/company";
import type { Order, RequestThread, SubOrder, ThreadAuthor, ThreadMessage } from "@/types";

/* ==========================================================================
   მოთხოვნის მიმოწერა: მყიდველი, მაღაზია და ადმინი ერთ ადგილას.

   დამკვეთის შენიშვნა (30.10.2026): გაუქმებისა და დაბრუნების დეტალები
   ტელეფონით თანხმდებოდა, ზარი კი კვალს არ ტოვებს. დავის დროს თითოეული
   მხარის საკუთარი სიტყვაა საჭირო და არა ადმინის მონათხრობი, ამიტომ ეს
   ჩატია და არა ადმინის ჟურნალი.

   სამი წესი:
   - **წერილი მხოლოდ ემატება.** შეცვლა და წაშლა არ არსებობს: მიმოწერა,
     რომლის გასწორებაც შეიძლება, მტკიცებულება აღარ არის.
   - **წერა მხოლოდ ღია მოთხოვნაზეა.** ეს მოთხოვნის მიმოწერაა და არა
     მყიდველისა და მაღაზიის ზოგადი ჩატი. მოთხოვნის დახურვის შემდეგ ის
     რჩება წასაკითხად.
   - **ერთი დოკუმენტი ერთ ნაწილზე.** ქვეკოლექცია ყოველ წერილზე ცალკე
     წაკითხვას ნიშნავდა; მასივი ერთ წაკითხვაში მოდის, ჭერი კი ზომას ზღუდავს
     (100 წერილი × 1000 სიმბოლო ერთ მეგაბაიტზე ბევრად ნაკლებია).
   ========================================================================== */

/** ერთი წერილის სიგრძე */
export const MAX_MESSAGE = 1000;

/**
 * წერილების ჭერი ერთ მიმოწერაზე.
 *
 * მყიდველის მხარე ავტორიზაციის გარეშეა (ბმული), ანუ ბმულის მქონეს
 * შეუძლია ბევრი დაწეროს და ყოველი წერილი მაღაზიასა და ადმინს შეტყობინებას
 * უგზავნის. ჭერი ამ ზიანს ზღუდავს; ჩვეულებრივ მოთხოვნას ათიც არ სჭირდება.
 */
export const MAX_MESSAGES = 100;

/**
 * ფოტოების ჭერი ერთ წერილზე. დაზიანების ჩვენებას სამი სრულიად ჰყოფნის,
 * ბმულით მოსული სტუმრისთვის კი ეს ბოროტად გამოყენების ზღვარიცაა.
 */
export const MAX_PHOTOS = 3;

/** საქაღალდე, სადაც მიმოწერის ფოტოს ხელმოწერა სვამს (`signUpload`) */
export const EVIDENCE_FOLDER = "evidence";

/**
 * მიმოწერის ფოტოს id ზუსტად ის ფორმაა, რასაც `signUpload` აწერს ხელს:
 * `evidence/` და 20 თექვსმეტობითი სიმბოლო. ბმული, სქემა, `..` ან ჰარი
 * ვერ გაივლის, ანუ მისამართი ყოველთვის ჩვენს ანგარიშზე აეწყობა. და
 * კატალოგის სურათი ან სხვისი ატვირთული ფაილიც ვერ ჩაჯდება მტკიცებულებად:
 * იქ მხოლოდ მიმოწერისთვის ხელმოწერილი ფაილი ხვდება.
 */
const PHOTO_ID = new RegExp(`^${EVIDENCE_FOLDER}/[a-f0-9]{20}$`);

/** იგივე ტექსტი იმავე ავტორისგან ამ დროში ორჯერ დაჭერად ითვლება */
const REPEAT_WINDOW_MS = 5 * 60 * 1000;

/** შეტყობინებაში წერილის რამდენი სიმბოლო ჩანს */
const EXCERPT = 200;

export class ThreadError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 409
  ) {
    super(message);
  }
}

/** მიმოწერა, როგორც მას პანელი ან მყიდველის გვერდი ხედავს */
export interface ThreadView {
  messages: ThreadMessage[];
  /** მოთხოვნა ღიაა, ანუ წერა შეიძლება */
  open: boolean;
  /**
   * მყიდველს ფოსტა აქვს მითითებული. მის გარეშე სტუმარი წერილს მხოლოდ
   * მაშინ ნახავს, როცა შეკვეთის ბმულს თავად გახსნის: SMS-ს მიმოწერა არ
   * აგზავნის, რადგან ყოველი SMS ფული ჯდება. მაღაზიამ და ადმინმა ეს უნდა
   * იცოდნენ, რომ პასუხს ტყუილად არ დაელოდონ.
   */
  buyerHasEmail: boolean;
}

export function threadRef(orderId: string, vendorId: string) {
  return adminDb
    .collection(COLLECTIONS.requestThreads)
    .doc(`${orderId}__${vendorId}`);
}

/** წერა შეიძლება მხოლოდ მაშინ, როცა ამ ნაწილზე მოთხოვნა ღიაა */
export function isThreadOpen(sub: Pick<SubOrder, "status" | "cancelRequested" | "returnRequested">): boolean {
  return sub.status !== "cancelled" && Boolean(sub.cancelRequested || sub.returnRequested);
}

/**
 * ტექსტი შენახვამდე: მართვის სიმბოლოები გარეთ, ზედმეტი ცარიელი
 * სტრიქონები ერთად, სიგრძე ჭერამდე. React ტექსტს ისედაც აესკეიპებს,
 * ანუ HTML-ის გაფილტვრა აქ საჭირო არ არის.
 */
export function cleanMessage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_MESSAGE);
}

/**
 * ფოტოების სია შენახვამდე: მხოლოდ ჩვენი ფორმატის id, განმეორების გარეშე,
 * ჭერამდე. არასწორი ჩანაწერი უარდება და არა ჩუმად იშლება: მყიდველმა
 * უნდა იცოდეს, რომ ფოტო არ გაიგზავნა.
 */
export function cleanPhotos(raw: unknown): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new ThreadError("ფოტოები ვერ წავიკითხეთ. სცადეთ ხელახლა.", 400);
  const photos = [...new Set(raw)];
  if (photos.length > MAX_PHOTOS) {
    throw new ThreadError(`ერთ წერილზე მაქსიმუმ ${MAX_PHOTOS} ფოტო შეიძლება.`, 400);
  }
  for (const photo of photos) {
    if (typeof photo !== "string" || !PHOTO_ID.test(photo)) {
      throw new ThreadError("ფოტო ვერ მიემაგრა. ატვირთეთ ის ხელახლა.", 400);
    }
  }
  return photos as string[];
}

/** მიმოწერის წაკითხვა, ან `null`, თუ შეკვეთა ან ნაწილი არ არსებობს */
export async function readThread(orderId: string, vendorId: string): Promise<ThreadView | null> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);
  const [orderSnap, subSnap, threadSnap] = await adminDb.getAll(
    orderRef,
    subRef,
    threadRef(orderId, vendorId)
  );
  if (!orderSnap.exists || !subSnap.exists) return null;
  const order = orderSnap.data() as Order;
  return {
    messages: threadSnap.exists ? ((threadSnap.data() as RequestThread).messages ?? []) : [],
    open: isThreadOpen(subSnap.data() as SubOrder),
    buyerHasEmail: Boolean(order.customerEmail?.trim()),
  };
}

/**
 * ახალი წერილი.
 *
 * ტრანზაქციაში, რომ ორი ერთდროული წერილიდან ერთი არ დაიკარგოს: მასივი
 * იკითხება, ემატება და იწერება ერთად. `arrayUnion` აქ არ გამოდგება, რადგან
 * ის ერთნაირ ელემენტს ორჯერ არ წერს, ჭერსაც ვერ შეამოწმებს.
 *
 * შეტყობინება commit-ის შემდეგ მიდის, დანარჩენ ორ მხარეს: მყიდველი
 * წერს, მაღაზიასა და ადმინს ეცნობება და ა.შ.
 *
 * @param by ავტორის uid (მაღაზია, ადმინი), მყიდველის ბმულზე `null`
 */
export async function postMessage(
  orderId: string,
  vendorId: string,
  from: ThreadAuthor,
  by: string | null,
  raw: unknown,
  rawPhotos?: unknown
): Promise<ThreadView> {
  const text = cleanMessage(raw);
  const photos = cleanPhotos(rawPhotos);
  if (!text && photos.length === 0) {
    throw new ThreadError("დაწერეთ წერილის ტექსტი ან დაურთეთ ფოტო.", 400);
  }

  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const subRef = orderRef.collection(COLLECTIONS.subOrders).doc(vendorId);
  const ref = threadRef(orderId, vendorId);

  let messages: ThreadMessage[] = [];
  let repeated = false;
  let context: {
    kind: "cancel" | "return";
    customerUid: string;
    buyerName: string;
    email: string;
    linkCode: string | null;
  } | null = null;

  await adminDb.runTransaction(async (tx) => {
    repeated = false;
    context = null;
    const [orderSnap, subSnap, threadSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(subRef),
      tx.get(ref),
    ]);
    if (!orderSnap.exists || !subSnap.exists) {
      throw new ThreadError("შეკვეთა ვერ მოიძებნა.", 404);
    }
    const order = orderSnap.data() as Order;
    const sub = subSnap.data() as SubOrder;
    if (!isThreadOpen(sub)) {
      throw new ThreadError(
        "ამ ნაწილზე ღია მოთხოვნა აღარ არის, ამიტომ მიმოწერა დახურულია. განაახლეთ გვერდი."
      );
    }

    context = {
      kind: sub.returnRequested ? "return" : "cancel",
      customerUid: order.customerUid,
      buyerName: order.customerName?.trim() ?? "",
      email: order.customerEmail?.trim() ?? "",
      linkCode: order.linkCode ?? null,
    };

    const thread = threadSnap.exists ? (threadSnap.data() as RequestThread) : null;
    const previous = thread?.messages ?? [];
    const authors = thread?.authors ?? previous.map(() => null);
    const now = Date.now();

    /* ორჯერ დაჭერა ან ნელი ქსელის შემდეგ ხელახლა გაგზავნა: იგივე ტექსტი
       იმავე მხრიდან მეორედ არ იწერება და მეორე შეტყობინებასაც არ აგზავნის. */
    const last = previous.at(-1);
    if (
      last &&
      last.from === from &&
      last.text === text &&
      (last.photos ?? []).join() === photos.join() &&
      now - last.at < REPEAT_WINDOW_MS
    ) {
      repeated = true;
      messages = previous;
      return;
    }
    if (previous.length >= MAX_MESSAGES) {
      throw new ThreadError(
        `მიმოწერაში ${MAX_MESSAGES} წერილია, მეტი აღარ ეტევა. დაგვირეკეთ: ${COMPANY.phone}.`
      );
    }

    const message: ThreadMessage = {
      id: randomBytes(6).toString("hex"),
      at: now,
      from,
      text,
      ...(photos.length > 0 ? { photos } : {}),
    };
    messages = [...previous, message];
    tx.set(ref, {
      orderId,
      vendorId,
      messages,
      authors: [...authors, by],
      updatedAt: now,
    } satisfies RequestThread);
    tx.update(subRef, { messageCount: messages.length });

  });

  const done = context as {
    kind: "cancel" | "return";
    customerUid: string;
    buyerName: string;
    email: string;
    linkCode: string | null;
  } | null;
  const view: ThreadView = { messages, open: true, buyerHasEmail: Boolean(done?.email) };
  if (repeated || !done) return view;
  const { kind, customerUid, buyerName, email, linkCode } = done;

  const latest = messages.at(-1)?.text ?? "";
  const attached = messages.at(-1)?.photos?.length ?? 0;
  /* ფოტო შეტყობინებაში არ ჩანს, მაგრამ უნდა ეწეროს, რომ ერთვის: სწორედ
     მის გამო გახსნის ადამიანი მიმოწერას */
  const excerpt = latest
    ? `${latest.length > EXCERPT ? `${latest.slice(0, EXCERPT)}…` : latest}${
        attached ? ` (ერთვის ${attached} ფოტო)` : ""
      }`
    : `გამოგზავნა ${attached} ფოტო`;
  const shop = (await shopNameForNotice(vendorId)) || "მაღაზია";
  const buyer = buyerName || "მყიდველი";
  const title = orderNoticeTitle(
    `ახალი წერილი: ${kind === "return" ? "დაბრუნება" : "გაუქმება"}`,
    orderId
  );

  const entries: NotifyEntry[] = [];
  if (from !== "buyer") {
    entries.push({
      uid: customerUid,
      email,
      type: "order.message",
      title,
      body: `${from === "vendor" ? shop : "all4kids"}: ${excerpt}`,
      ...buyerLink(await ensureOrderLink(orderId, linkCode)),
    });
  }
  if (from !== "vendor") {
    entries.push({
      uid: vendorId,
      type: "order.message",
      title,
      body: `${from === "buyer" ? buyer : "all4kids"}: ${excerpt}`,
      href: "/vendor/orders",
      linkLabel: "პასუხი პანელიდან",
    });
  }
  /* ადმინს ორივე სახელი ეწერება, როგორც ყველა ადმინის შეტყობინებაში
     (AGENTS.md): რომელ მაღაზიასა და რომელ მყიდველს ეხება. */
  if (from !== "admin") {
    for (const uid of await adminUids()) {
      entries.push({
        uid,
        type: "order.message",
        title,
        body: `${shop}, ${buyer}. წერს ${from === "buyer" ? "მყიდველი" : "მაღაზია"}: ${excerpt}`,
        href: "/admin/orders",
      });
    }
  }
  await notify(entries);
  return view;
}

/** შეცდომა პასუხად: ჩვენი უარი თავისი კოდით, დანარჩენი 500 და ჟურნალი */
export function threadFailure(error: unknown, where: string): NextResponse {
  if (error instanceof ThreadError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`${where} failed`, error);
  return NextResponse.json(
    { error: "წერილი ვერ გაიგზავნა. სცადეთ ხელახლა." },
    { status: 500 }
  );
}
