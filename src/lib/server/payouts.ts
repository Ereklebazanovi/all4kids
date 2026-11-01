import "server-only";

import { AggregateField } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { formatDate, gel } from "@/lib/format";
import { notify } from "@/lib/server/notify";
import type { PayoutRecord, SubOrder, Vendor } from "@/types";

export class PayoutError extends Error {}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

/* ==========================================================================
   გადარიცხვები.

   ადრე ორივე ფუნქცია ვენდორის **ყველა** შეკვეთას კითხულობდა და გადახდილს
   მეხსიერებაში არჩევდა. სიის ღირებულება იყო ვენდორების რაოდენობა
   გამრავლებული მათი შეკვეთების ისტორიაზე, გვერდის ყოველ გახსნაზე, ხოლო
   `recordPayout` იმავე შეუზღუდავ მოთხოვნას ტრანზაქციის შიგნით უშვებდა.
   ტრანზაქცია ყველა დაბრუნებულ დოკუმენტს კეტავს, ანუ ის დროთა განმავლობაში
   არა უბრალოდ ძვირდებოდა, არამედ ჩავარდებოდა, და სწორედ იმ ღილაკზე,
   რომელიც ფულს გზავნის.

   ახლა ორივე პირდაპირ გადასარიცხებს ეკითხება (`awaitingPayout == true`).
   ღირებულება გადაურიცხავი ჩანაწერების რაოდენობას მიჰყვება და არა შეკვეთების
   ისტორიას: გატარებული ჩანაწერი მოთხოვნიდან სამუდამოდ ქრება.

   მეორე პირობა `payoutEligibleAt <= now` მომწიფებას ამოწმებს: თანხა
   ვენდორს ეკუთვნის გადახდისთანავე, მაგრამ გადარიცხვადი ხდება მხოლოდ
   მყიდველის დაბრუნების ვადის გასვლის შემდეგ (ვენდორის წესები, 10.1).
   ========================================================================== */

/**
 * სიის ასაგებად რამდენ ჩანაწერს ვკითხულობთ ერთდროულად.
 *
 * ლიმიტი აქ იმიტომ არის, რომ შეუზღუდავი მოთხოვნა ზუსტად ის შეცდომაა,
 * რომელსაც ვასწორებთ. თუ ჭერს მივაღწიეთ, სია ღიად ამბობს, რომ არასრულია:
 * მდუმარედ ნაკლები თანხის ჩვენება ყველაზე ცუდი ვარიანტია.
 */
const PREVIEW_LIMIT = 2000;

/**
 * ერთ გატარებაზე რამდენი ქვე-შეკვეთა ითვლება.
 *
 * Firestore-ის ტრანზაქციას 500 ჩაწერის ჭერი აქვს, ანუ ეს ლიმიტი ტექნიკური
 * აუცილებლობაა და არა მოხერხება. ნაწილობრივი გატარება უსაფრთხოა: თანხა
 * ზუსტად იმ ჩანაწერებით ითვლება, რომლებიც აქვე მოინიშნა, და ბალანსიც
 * ზუსტად იმდენით მცირდება. დარჩენილი მომდევნო გატარებაზე გადადის.
 */
const PAYOUT_BATCH = 300;

/** getAll ერთ მოთხოვნაში ბევრ დოკუმენტს ვერ იტევს, ამიტომ ულუფებად */
const READ_CHUNK = 200;

export interface PayoutPreview {
  vendorId: string;
  businessName: string;
  /** მომწიფებული თანხა (გაყიდვები − საკომისიო + მიტანა) */
  amount: number;
  /**
   * ვენდორის დავალიანება, რომელიც ამ გატარებას გამოაკლდება.
   *
   * ჩნდება მაშინ, როცა უკვე გადარიცხულ შეკვეთაზე მოგვიწია მყიდველისთვის
   * თანხის დაბრუნება. ადმინმა ეს უნდა ხედავდეს, თორემ გადარიცხული თანხა
   * სიაში ნაჩვენებზე ნაკლები იქნება და მიზეზი გაუგებარი დარჩება.
   */
  debt: number;
  /** რეალურად გასაგზავნი: მომწიფებული თანხა დავალიანების გამოკლებით */
  payable: number;
  grossSales: number;
  commissionAmount: number;
  orderCount: number;
  /** სად უნდა გადაირიცხოს. ცარიელი ნიშნავს, რომ ვენდორს ჯერ არ შეუვსია */
  iban: string;
  accountHolder: string;
  /** როდის შეიცვალა ანგარიშის ნომერი, თუ ოდესმე შეიცვალა (`PayoutDetails.changedAt`) */
  payoutChangedAt: number | null;
}

export interface PayoutOverview {
  previews: PayoutPreview[];
  /** სია შეიკვეცა: ნაჩვენებზე მეტი გადასარიცხი ჩანაწერი არსებობს */
  truncated: boolean;
}

interface VendorTotals {
  grossSales: number;
  commissionAmount: number;
  amount: number;
  orderCount: number;
}

/**
 * მომწიფებული თანხიდან დავალიანების გამოკლება. ერთადერთი ადგილი, სადაც ეს
 * ფორმულა წერია.
 *
 * ადმინის სია, გატარება და ვენდორის პანელი სამივე ამას იძახებს. ადრე
 * ვენდორის პანელს საკუთარი ფორმულა ჰქონდა (უბრალოდ `pendingBalance`), და
 * ვენდორი 180-ს ხედავდა, როცა ადმინი 90-ს გზავნიდა: ვალი ერთ მხარეს
 * ითვლებოდა, მეორეზე კი არა.
 */
export function settleDebt(
  matured: number,
  debt: number
): { debtApplied: number; payable: number; debtLeft: number } {
  const debtApplied = money(Math.min(Math.max(debt, 0), Math.max(matured, 0)));
  return {
    debtApplied,
    payable: money(Math.max(matured, 0) - debtApplied),
    debtLeft: money(Math.max(debt, 0) - debtApplied),
  };
}

/**
 * გადასარიცხი ჩანაწერები: გადაურიცხავი და ვადადამდგარი. ადმინის სიაც და
 * ვენდორის პანელიც ზუსტად ამ პირობით ითვლის, რომ ორი ციფრი ვერ დაშორდეს.
 */
function maturedQuery(now: number, vendorId?: string) {
  let query: FirebaseFirestore.Query = adminDb.collectionGroup(COLLECTIONS.subOrders);
  if (vendorId) query = query.where("vendorId", "==", vendorId);
  return query
    .where("awaitingPayout", "==", true)
    .where("payoutEligibleAt", "<=", now);
}

export interface VendorPayoutSummary {
  /** ვადადამდგარი თანხა, დავალიანების გამოკლებამდე */
  matured: number;
  /** მთელი დავალიანება ახლა */
  debt: number;
  /** რამდენი დავალიანება გამოაკლდება შემდეგ გადარიცხვას */
  debtApplied: number;
  /** შემდეგი გადარიცხვა: ზუსტად ის, რასაც ადმინი სიაში ხედავს */
  nextPayout: number;
  /** რამდენი დავალიანება დარჩება შემდეგი გადარიცხვის შემდეგ */
  debtLeft: number;
  /** ვენდორს ეკუთვნის, მაგრამ ვადა ჯერ არ დამდგარა (ან ჯერ არ ჩაბარებულა) */
  maturing: number;
  totalSales: number;
  totalCommission: number;
  totalPaidOut: number;
  payoutCount: number;
}

/**
 * ვენდორის ფინანსების ჯამი, იმავე წესით, რითაც ადმინის გადარიცხვების სია.
 *
 * ჩანაწერები არ იკითხება: ორი აგრეგაციაა, ანუ ათას ჩანაწერამდე თითო
 * წაკითხვა, რამდენი შეკვეთაც არ უნდა ელოდებოდეს. `pendingBalance` აქ
 * განზრახ არ გამოიყენება: მასში მოუმწიფებელი თანხაც ზის, და სწორედ ამ
 * ციფრის „მისაღებად" ჩვენებამ აჩვენა ვენდორს ის, რაც არ გადაერიცხებოდა.
 */
export async function getVendorPayoutSummary(
  vendorId: string
): Promise<VendorPayoutSummary> {
  const now = Date.now();
  const earnings = { total: AggregateField.sum("vendorEarnings") };
  const [maturedSnap, maturingSnap, vendorSnap, salesSnap, payoutSnap] = await Promise.all([
    maturedQuery(now, vendorId).aggregate(earnings).get(),
    adminDb
      .collectionGroup(COLLECTIONS.subOrders)
      .where("vendorId", "==", vendorId)
      .where("awaitingPayout", "==", true)
      .where("payoutEligibleAt", ">", now)
      .aggregate(earnings)
      .get(),
    adminDb.collection(COLLECTIONS.vendors).doc(vendorId).get(),
    adminDb.collectionGroup(COLLECTIONS.subOrders)
      .where("vendorId", "==", vendorId)
      .where("paymentStatus", "in", ["paid", "refunded"])
      .where("status", "in", ["new", "confirmed", "shipped", "delivered"])
      .aggregate({ sales: AggregateField.sum("itemsTotal"), commission: AggregateField.sum("commissionAmount") }).get(),
    adminDb.collection(COLLECTIONS.vendors).doc(vendorId).collection(COLLECTIONS.payouts)
      .aggregate({ amount: AggregateField.sum("amount"), count: AggregateField.count() }).get(),
  ]);

  const matured = money(maturedSnap.data().total ?? 0);
  const debt = vendorSnap.exists ? ((vendorSnap.data() as Vendor).payoutDebt ?? 0) : 0;
  const { debtApplied, payable, debtLeft } = settleDebt(matured, debt);

  return {
    matured,
    debt: money(debt),
    debtApplied,
    nextPayout: payable,
    debtLeft,
    maturing: money(maturingSnap.data().total ?? 0),
    totalSales: money(salesSnap.data().sales ?? 0),
    totalCommission: money(salesSnap.data().commission ?? 0),
    totalPaidOut: money(payoutSnap.data().amount ?? 0),
    payoutCount: payoutSnap.data().count,
  };
}

async function readVendors(ids: string[]): Promise<Map<string, Vendor>> {
  const vendors = new Map<string, Vendor>();
  for (let index = 0; index < ids.length; index += READ_CHUNK) {
    const refs = ids
      .slice(index, index + READ_CHUNK)
      .map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id));
    const snaps = await adminDb.getAll(...refs);
    for (const snap of snaps) {
      if (snap.exists) vendors.set(snap.id, snap.data() as Vendor);
    }
  }
  return vendors;
}

/** ყველა ვენდორი, ვისაც გადასარიცხი თანხა აქვს */
export async function getPayoutPreviews(): Promise<PayoutOverview> {
  /* ერთი collection group მოთხოვნა ყველა ვენდორზე ერთად, და არა თითო
     ვენდორზე თითო მოთხოვნა. ერთით მეტს ვითხოვთ, რომ ჭერზე მიღწევა
     ცალსახად გაირკვეს. */
  const snap = await maturedQuery(Date.now())
    .limit(PREVIEW_LIMIT + 1)
    .get();

  const truncated = snap.size > PREVIEW_LIMIT;
  const docs = truncated ? snap.docs.slice(0, PREVIEW_LIMIT) : snap.docs;

  const totals = new Map<string, VendorTotals>();
  for (const doc of docs) {
    const sub = doc.data() as SubOrder;
    const entry = totals.get(sub.vendorId) ?? {
      grossSales: 0,
      commissionAmount: 0,
      amount: 0,
      orderCount: 0,
    };
    entry.grossSales = money(entry.grossSales + sub.itemsTotal);
    entry.commissionAmount = money(entry.commissionAmount + sub.commissionAmount);
    entry.amount = money(entry.amount + sub.vendorEarnings);
    entry.orderCount += 1;
    totals.set(sub.vendorId, entry);
  }

  if (totals.size === 0) return { previews: [], truncated };

  // მხოლოდ ის ვენდორები, ვისაც თანხა ეკუთვნის. დანარჩენების წაკითხვა ზედმეტია
  const vendorIds = [...totals.keys()];
  const vendors = await readVendors(vendorIds);

  const previews = vendorIds.map((vendorId) => {
    const entry = totals.get(vendorId)!;
    const vendor = vendors.get(vendorId);
    const debt = vendor?.payoutDebt ?? 0;
    return {
      vendorId,
      businessName: vendor?.businessName ?? "წაშლილი გამყიდველი",
      amount: entry.amount,
      debt,
      payable: settleDebt(entry.amount, debt).payable,
      grossSales: entry.grossSales,
      commissionAmount: entry.commissionAmount,
      orderCount: entry.orderCount,
      iban: vendor?.payout?.iban ?? "",
      accountHolder: vendor?.payout?.accountHolder ?? "",
      payoutChangedAt: vendor?.payout?.changedAt ?? null,
    };
  });

  return {
    /* დავალიანებით სრულად შთანთქმული ვენდორიც სიაში რჩება: გატარება მაშინაც
       საჭიროა, რადგან ის ჩანაწერებს ხურავს და ვალს ამცირებს. */
    previews: previews
      .filter((preview) => preview.amount > 0)
      .sort((a, b) => b.payable - a.payable),
    truncated,
  };
}

/**
 * გადარიცხვის დაფიქსირება, ატომურად:
 * ჟურნალში ჩანაწერი + ბალანსის შემცირება + ქვე-შეკვეთების მონიშვნა.
 * თუ რომელიმე ჩავარდა, არაფერი იწერება, თანხა ვერსად „დაიკარგება".
 */
export async function recordPayout(
  vendorId: string,
  adminUid: string,
  note?: string
): Promise<PayoutRecord> {
  const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(vendorId);
  const payoutRef = vendorRef.collection(COLLECTIONS.payouts).doc();

  /* მფლობელი ტრანზაქციიდან გამოაქვს, რომ შეტყობინებამ ვენდორის დოკუმენტი
     მეორედ არ წაიკითხოს. ტრანზაქციამ შეიძლება რამდენჯერმე გაირბინოს, ბოლო
     გარბენის მნიშვნელობა კი ზუსტად ის არის, რაც ჩაიწერა. */
  let ownerUid = vendorId;
  // იმავე მიზეზით, რითაც `ownerUid`: ამონაწერს ანგარიშის ბოლო ციფრები სჭირდება
  let iban = "";

  const payout = await adminDb.runTransaction(async (tx) => {
    const vendorSnap = await tx.get(vendorRef);
    if (!vendorSnap.exists) throw new PayoutError("ვენდორი ვერ მოიძებნა");

    /* ანგარიშის გარეშე გადარიცხვა არ ტარდება.
       ეს არ არის ფორმალობა: ჟურნალში ჩანაწერი ნიშნავს „ფული გაგზავნილია"
       და ბალანსსაც აკლებს. თუ ანგარიში არ ვიცით, ფული არსად გაგზავნილა და
       ჩანაწერი ტყუილი იქნებოდა. */
    const vendor = vendorSnap.data() as Vendor;
    ownerUid = vendor.ownerUid ?? vendorId;
    if (!vendor.payout?.iban) {
      throw new PayoutError(
        "ვენდორს საბანკო ანგარიში შევსებული არ აქვს. გადარიცხვა ვერ გატარდება."
      );
    }
    iban = vendor.payout.iban;

    // ერთი მიზნობრივი მოთხოვნა მხოლოდ ამ ვენდორის მომწიფებულ გადასარიცხებზე
    const subSnaps = await tx.get(
      maturedQuery(Date.now(), vendorId).limit(PAYOUT_BATCH)
    );

    let grossSales = 0;
    let commissionAmount = 0;
    let matured = 0;

    for (const snap of subSnaps.docs) {
      const sub = snap.data() as SubOrder;
      grossSales = money(grossSales + sub.itemsTotal);
      commissionAmount = money(commissionAmount + sub.commissionAmount);
      matured = money(matured + sub.vendorEarnings);
    }

    if (matured <= 0) throw new PayoutError("გადასარიცხი თანხა არ არის");

    /* დავალიანება ჯერ იფარება და მხოლოდ ნაშთი მიდის ვენდორთან. თუ ვალი
       მთელ თანხას შთანთქავს, გატარება მაინც ხდება: ჩანაწერები იხურება,
       ვალი მცირდება, ჟურნალში კი ნული ეწერება და მიზეზიც იქვე ჩანს. */
    const { debtApplied, payable: amount } = settleDebt(
      matured,
      vendor.payoutDebt ?? 0
    );

    const now = Date.now();
    const payout: PayoutRecord = {
      id: payoutRef.id,
      vendorId,
      amount,
      grossSales,
      commissionAmount,
      orderCount: subSnaps.docs.length,
      recordedBy: adminUid,
      createdAt: now,
      ...(debtApplied > 0 ? { debtApplied } : {}),
      ...(note ? { note } : {}),
    };

    tx.set(payoutRef, payout);
    tx.update(vendorRef, {
      /* ბალანსი მომწიფებული თანხით მცირდება და არა გაგზავნილით: ჩანაწერები
         ხურავს სწორედ ამ თანხას, დავალიანება კი ცალკე იწერება, რომ ორჯერ
         არ ჩამოიჭრას. არ ვანულებთ, რომ მოუმწიფებელი თანხა არ წაიშალოს.
         `increment` არა: ის ჯამს არ ამრგვალებს (იხ. `money`, orders.ts).
         ვენდორი ამ ტრანზაქციაში წაკითხულია, ანუ პარალელური გაყიდვა ჯამს
         ვერ გამოტოვებს: ტრანზაქცია თავიდან გაეშვება. */
      pendingBalance: money((vendor.pendingBalance ?? 0) - matured),
      ...(debtApplied > 0
        ? { payoutDebt: money((vendor.payoutDebt ?? 0) - debtApplied) }
        : {}),
      updatedAt: now,
    });
    for (const snap of subSnaps.docs) {
      // `paidOutAt` და `awaitingPayout` ერთად, რომ ვერ დაშორდნენ
      tx.update(snap.ref, {
        paidOutAt: now,
        awaitingPayout: false,
        updatedAt: now,
      });
    }

    return payout;
  });

  /* შეტყობინება ტრანზაქციის შემდეგ და არა შიგნით: ფული უკვე გაგზავნილია და
     შეტყობინების ჩავარდნამ გატარება უკან არ უნდა დააბრუნოს.

     ვენდორისთვის ეს ყველაზე მნიშვნელოვანი ამბავია და დღემდე ჩუმად ხდებოდა:
     ბალანსი უბრალოდ მცირდებოდა და მიზეზი მხოლოდ ფინანსების გვერდზე ჩანდა,
     თუ იქ თავისით შევიდოდა. თანხა ტექსტში იწერება და აღარ იცვლება: ეს
     ჩანაწერი კონკრეტულ გატარებას ეხება და არა მიმდინარე ბალანსს.

     ვალით სრულად შთანთქმული გატარებაც იგზავნება, თორემ ვენდორი ნახავს, რომ
     ბალანსი დაეცა, და ვერაფრით გაიგებს, სად წავიდა. */
  const debtApplied = payout.debtApplied ?? 0;
  await notify([
    {
      uid: ownerUid,
      type: "payout.sent",
      title: payout.amount > 0 ? "თანხა გადმოგერიცხათ" : "დავალიანება დაიფარა",
      body:
        payout.amount > 0
          ? debtApplied > 0
            ? `${gel(payout.amount)} გაიგზავნა თქვენს ანგარიშზე. ${gel(debtApplied)} დავალიანების დასაფარად ჩაითვალა.`
            : `${gel(payout.amount)} გაიგზავნა თქვენს ანგარიშზე.`
          : `${gel(debtApplied)} სრულად დავალიანების დასაფარად ჩაითვალა, ამიტომ გადარიცხვა არ მომხდარა.`,
      href: "/vendor/finance",
      lines: payoutStatement(payout, iban),
    },
  ]);

  return payout;
}

/**
 * ამონაწერი წერილში (დანართი 2.3).
 *
 * ხელშეკრულება პირდაპირ ამბობს: „თანხის ჩარიცხვისას ვენდორი ავტომატურად
 * მიიღებს **დეტალურ** ამონაწერს". ერთი ციფრი დეტალი არ არის: ვენდორმა
 * უნდა შეძლოს ამ წერილის თავის ჟურნალთან შედარება, ანუ უნდა ხედავდეს,
 * რამდენი შეკვეთა დაიხურა, რა იყო ბრუნვა და რამდენი დაიკავა პლატფორმამ.
 *
 * გატარების ნომერი ბოლო ხაზია და არა შემთხვევით: სწორედ ის არის ის
 * იდენტიფიკატორი, რომელსაც ვენდორი წერს, როცა კითხვას სვამს.
 */
function payoutStatement(payout: PayoutRecord, iban: string): string[] {
  const lines = [
    // თბილისის დროით, სერვერის UTC-ზე და ka-GE-ს არსებობაზე დამოუკიდებლად
    `თარიღი: ${formatDate(payout.createdAt)}`,
    `დახურული შეკვეთები: ${payout.orderCount ?? 0}`,
    `გაყიდვები: ${gel(payout.grossSales)}`,
    `პლატფორმის საკომისიო: ${gel(-payout.commissionAmount)}`,
  ];
  if (payout.debtApplied) {
    lines.push(`დავალიანების დაფარვა: ${gel(-payout.debtApplied)}`);
  }
  lines.push(`გადარიცხული: ${gel(payout.amount)}`);
  /* ანგარიშის ბოლო ოთხი ნიშანი და არა სრული IBAN: ვენდორმა უნდა ამოიცნოს,
     რომელ ანგარიშზეა თანხა, წერილი კი ჩვეულებრივი ფოსტაა და მასში სრული
     რეკვიზიტის წერა ზედმეტია. */
  if (iban) lines.push(`ანგარიში: ...${iban.slice(-4)}`);
  if (payout.note) lines.push(`დანიშნულება: ${payout.note}`);
  lines.push(`გატარების ნომერი: ${payout.id}`);
  return lines;
}
