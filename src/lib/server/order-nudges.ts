import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { adminUids, notify, type NotifyEntry } from "@/lib/server/notify";
import { orderNoticeTitle } from "@/lib/server/orders";
import { nudgeStage, vendorShouldBeNudged } from "@/lib/order-nudges.mjs";
import type { SubOrder, Vendor } from "@/types";

/* ==========================================================================
   გაჭედილი შეკვეთების დილის შემოწმება.

   ორი რამ ხდება: მაღაზიას ერთხელ ახსენდება ის ნაბიჯი, რომელსაც არ
   აკეთებს (დადასტურება, გაგზავნა, ჩაბარების მონიშვნა, დაბრუნებაზე პასუხი),
   ადმინს კი დილით ერთი შეტყობინება მოსდის ყველაფრით, რაც ჯერ კიდევ
   გაჭედილია. ადმინი ერთს იღებს და არა ათს: ეს მისი დღის სიაა.

   რა ითვლება გაჭედილად, `lib/order-nudges.mjs` წყვეტს და `nudge-check.mjs`
   ამოწმებს. აქ მხოლოდ კითხვა, ჩაწერა და შეტყობინებაა.

   მოთხოვნები არსებულ ინდექსებზე დგას და მთელ კოლექციას არ კითხულობს:
   აქტიური შეკვეთები `awaitingPayout` და მომავალი `payoutEligibleAt`-ით
   (ყველა გადახდილი, ჯერ ჩაუბარებელი ან ახლახან ჩაბარებული), დანარჩენი კი
   ღია მოთხოვნების ორი დროშით, იგივე, რასაც ადმინის რიგი კითხულობს.
   ========================================================================== */

/** ერთ შემოწმებაზე აქტიური შეკვეთების ჭერი */
const SCAN_CAP = 500;
/** ღია მოთხოვნების ჭერი, იგივე სიდიდე, რასაც ადმინის რიგი აჩვენებს */
const REQUEST_CAP = 100;
/** ადმინის შეტყობინებაში მაგალითად ჩამოთვლილი შეკვეთები */
const DIGEST_EXAMPLES = 5;

type Stage = "new" | "confirmed" | "shipped" | "return" | "cancel";

const STAGE_LABEL: Record<Stage, string> = {
  new: "დაუდასტურებელი",
  confirmed: "გაუგზავნელი",
  shipped: "ჩაბარება არ მონიშნულა",
  return: "დაბრუნება მაღაზიის პასუხის გარეშე",
  cancel: "გაუქმება თქვენს გადაწყვეტილებას ელოდება",
};

/** მაღაზიის შეხსენება: რა ხდება და რა გააკეთოს */
function vendorNotice(stage: Stage, days: number, buyer: string): { title: string; body: string } {
  switch (stage) {
    case "new":
      return {
        title: "შეკვეთა დადასტურებას ელოდება",
        body: `${buyer}: გადახდილია ${days} სამუშაო დღის წინ. დაადასტურეთ და გააგზავნეთ, ან, თუ ნივთი არ გაქვთ, მოითხოვეთ გაუქმება: მყიდველი ელოდება.`,
      };
    case "confirmed":
      return {
        title: "შეკვეთა გაგზავნას ელოდება",
        body: `${buyer}: შეკვეთა ${days} სამუშაო დღის წინ გაფორმდა და ჯერ გაგზავნილად არ მოგინიშნავთ. როცა ამანათს კურიერს გადასცემთ, მონიშნეთ: მყიდველი SMS-ით გაიგებს.`,
      };
    case "shipped":
      return {
        title: "შეკვეთა ჩაბარდა?",
        body: `${buyer}: გაგზავნიდან ${days} დღე გავიდა. თუ მყიდველმა ამანათი მიიღო, მონიშნეთ ჩაბარებულად; თუ არა, გადაამოწმეთ კურიერთან.`,
      };
    default:
      return {
        title: "დაბრუნება თქვენს პასუხს ელოდება",
        body: `${buyer}: მოთხოვნიდან ${days} დღე გავიდა. როცა ნივთი მოგივათ, დააჭირეთ „ნივთი დამიბრუნდა“; თუ რამე გაურკვეველია, მიმოწერაში დაწერეთ. მყიდველს თანხა მოთხოვნიდან 14 დღეში უნდა დაუბრუნდეს.`,
      };
  }
}

/**
 * გაჭედილი შეკვეთების შემოწმება და შეხსენებები.
 *
 * @param scope მხოლოდ ამ მაღაზიები. ტესტისთვისაა: ტესტი ცოცხალ ბაზაზე
 *   ეშვება, და შემოწმება ნამდვილ მაღაზიებს შეხსენებას არ უნდა უგზავნიდეს.
 */
export async function nudgeStaleOrders(
  scope?: { vendorIds: string[] }
): Promise<{ scanned: number; stale: number; vendorNudges: number }> {
  const now = Date.now();
  const group = () => adminDb.collectionGroup(COLLECTIONS.subOrders);
  const inScope = (sub: SubOrder) => !scope || scope.vendorIds.includes(sub.vendorId);

  const active = scope
    ? await Promise.all(
        scope.vendorIds.map((vendorId) =>
          group()
            .where("vendorId", "==", vendorId)
            .where("awaitingPayout", "==", true)
            .where("payoutEligibleAt", ">", now)
            .limit(SCAN_CAP)
            .get()
        )
      )
    : [
        await group()
          .where("awaitingPayout", "==", true)
          .where("payoutEligibleAt", ">", now)
          .orderBy("payoutEligibleAt")
          .limit(SCAN_CAP)
          .get(),
      ];
  const [returns, cancels] = await Promise.all([
    group().where("returnRequested", "==", true).limit(REQUEST_CAP).get(),
    group().where("cancelRequested", "==", true).limit(REQUEST_CAP).get(),
  ]);

  /* ერთი ქვე-შეკვეთა რამდენიმე სიაში შეიძლება მოხვდეს: გასაღები ერთია */
  const subs = new Map<string, { sub: SubOrder; path: string }>();
  for (const snap of [...active, returns, cancels]) {
    for (const doc of snap.docs) {
      const sub = doc.data() as SubOrder;
      if (inScope(sub)) subs.set(doc.ref.path, { sub, path: doc.ref.path });
    }
  }

  const stale: { sub: SubOrder; path: string; stage: Stage; days: number }[] = [];
  for (const { sub, path } of subs.values()) {
    const found = nudgeStage(sub, now) as { stage: Stage; days: number } | null;
    if (found) stale.push({ sub, path, ...found });
  }
  if (stale.length === 0) return { scanned: subs.size, stale: 0, vendorNudges: 0 };

  /* მაღაზიას ერთხელ თითო ეტაპზე. ჯერ ჩანაწერი, მერე შეტყობინება: თუ
     შეტყობინება ჩავარდა, ხვალ ხელახლა აღარ მიდის, და ეს სჯობს იმას, რომ
     ყოველ დილით ერთი და იგივე მოუვიდეს. ადმინის სიაში ის მაინც რჩება. */
  const nudges = stale.filter((item) => vendorShouldBeNudged(item.sub, item));
  if (nudges.length > 0) {
    const batch = adminDb.batch();
    for (const item of nudges) {
      batch.update(adminDb.doc(item.path), { [`nudgedAt.${item.stage}`]: now });
    }
    await batch.commit();
  }

  const vendorIds = [...new Set(stale.map((item) => item.sub.vendorId))];
  const vendorSnaps = await adminDb.getAll(
    ...vendorIds.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
  );
  const shopName = new Map(
    vendorSnaps.map((snap) => [
      snap.id,
      (snap.exists ? (snap.data() as Vendor).businessName?.trim() : "") || "მაღაზია",
    ])
  );

  const entries: NotifyEntry[] = nudges.map((item) => {
    const notice = vendorNotice(item.stage, item.days, item.sub.customerName?.trim() || "მყიდველი");
    return {
      uid: item.sub.vendorId,
      type: "order.reminder",
      title: orderNoticeTitle(notice.title, item.sub.orderId),
      body: notice.body,
      href: "/vendor/orders",
    };
  });

  /* ადმინის დილის სია. ყველაზე ძველი წინ, მაღაზიის სახელით, როგორც ყოველ
     ადმინის შეტყობინებაში (AGENTS.md). სრული ჩამონათვალი წერილშია. */
  stale.sort((a, b) => b.days - a.days);
  const counts = (Object.keys(STAGE_LABEL) as Stage[])
    .map((stage) => [stage, stale.filter((item) => item.stage === stage).length] as const)
    .filter(([, count]) => count > 0)
    .map(([stage, count]) => `${STAGE_LABEL[stage]}: ${count}`);
  const describe = (item: (typeof stale)[number]) =>
    `#${item.sub.orderId.slice(0, 8)}, ${shopName.get(item.sub.vendorId)}: ${STAGE_LABEL[item.stage]}, ${item.days} დღე`;
  const digest = {
    type: "admin.digest" as const,
    title: `ყურადღება სჭირდება: ${stale.length} შეკვეთა`,
    body: `${counts.join("; ")}. ყველაზე ძველი: ${stale
      .slice(0, DIGEST_EXAMPLES)
      .map(describe)
      .join("; ")}.`,
    lines: stale.map(describe),
    href: "/admin/orders",
  };
  for (const uid of await adminUids()) entries.push({ uid, ...digest });

  await notify(entries);
  return { scanned: subs.size, stale: stale.length, vendorNudges: nudges.length };
}
