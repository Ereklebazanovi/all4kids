import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getSettings } from "@/services/settings";
import {
  deliveryDaysOf,
  platformDeliveryDays,
  vendorDeliveryFee,
} from "@/lib/delivery";
import { zoneFor } from "@/lib/regions";
import type { CartItem, Vendor } from "@/types";

/** ერთი ვენდორის წილი კალათაში: ჯამი და მიტანა */
export interface DeliveryLine {
  vendorId: string;
  vendorName: string;
  /**
   * ვისთან იდება ნასყიდობის ხელშეკრულება.
   *
   * ბრენდი და იურიდიული პირი ერთი და იგივე არ არის: მყიდველი „ჭიაჭუას"
   * იცნობს, ხელშეკრულებას კი შპს-სთან დებს. ცარიელია იმ ვენდორებზე,
   * რომლებმაც ეს ველი აქამდე არ შეავსეს, და მაშინ ეკრანზე `vendorName`
   * რჩება.
   */
  legalName: string;
  itemsTotal: number;
  /** null → ამ ქალაქში არ ზიდავს */
  fee: number | null;
  /** მიწოდების ვადა სამუშაო დღეებში, არჩეული ქალაქის ზონაზე */
  days: string;
  /** თავად მაღაზიამ თქვა ეს ვადა, თუ პლატფორმის ნაგულისხმევია */
  daysExact: boolean;
}

export interface DeliveryQuote {
  lines: DeliveryLine[];
  /** მიტანის ჯამი. null → ერთ-ერთი ვენდორი ამ ქალაქში არ ზიდავს */
  total: number | null;
  /** ვენდორები, რომლებიც არჩეულ ქალაქში არ ზიდავენ */
  unavailable: string[];
}

/** ვენდორის ის ნაწილი, რომელიც მიტანის ფასს განსაზღვრავს */
export type VendorTerms = Pick<Vendor, "delivery" | "deliveryFee"> & {
  businessName: string;
  legalName?: string;
};

export interface DeliveryTermsSnapshot {
  defaultFee: number;
  vendors: Map<string, VendorTerms>;
}

/* ==========================================================================
   წაკითხვა და კალკულაცია განზრახ ორ ფუნქციადაა გაყოფილი.

   მიტანის ფასი კალათის ჯამზეც არის დამოკიდებული და არა მხოლოდ ვენდორზე:
   ვენდორს შეიძლება ეწეროს „150 ლარიდან უფასოდ". ანუ რაოდენობის ყოველი
   ცვლილება ფასს ცვლის.

   როცა ორივე ერთ ფუნქციაში იყო, კალათა ბაზას მხოლოდ მაშინ ეკითხებოდა,
   როცა ვენდორების ნაკრები იცვლებოდა, ანუ პლიუსზე დაჭერით უფასო მიტანის
   ზღვრის გადალახვა ეკრანზე არ ჩანდა: მყიდველი ხედავდა 5 ლარს, სერვერი კი
   შეკვეთას 0-ით ქმნიდა. საპირისპირო გამოსავალი, ყოველ დაჭერაზე ხელახლა
   კითხვა, თითო კლიკს თითო წაკითხვად აქცევდა.

   ამიტომ პირობები ბაზიდან მხოლოდ მაშინ იკითხება, როცა ვენდორები
   იცვლებიან, ხოლო ფასი მათგან ყოველ ცვლილებაზე ადგილზე ითვლება. წესი
   კვლავ ერთია, `@/lib/delivery`-ში, და მას სერვერიც იძახებს.
   ========================================================================== */

/** ვენდორების მიტანის პირობები. ხარჯი: თითო ვენდორზე ერთი წაკითხვა. */
export async function loadDeliveryTerms(
  vendorIds: string[]
): Promise<DeliveryTermsSnapshot> {
  const unique = [...new Set(vendorIds)];
  const [settings, snaps] = await Promise.all([
    getSettings(),
    Promise.all(unique.map((id) => getDoc(doc(db, COLLECTIONS.vendors, id)))),
  ]);

  const vendors = new Map<string, VendorTerms>();
  snaps.forEach((snap, index) => {
    if (!snap.exists()) return;
    const vendor = snap.data() as Vendor;
    /* დამატებითი ველი დამატებით წაკითხვას არ ნიშნავს: დოკუმენტი ისედაც
       წაკითხულია და Firestore მთელ დოკუმენტს აბრუნებს. */
    vendors.set(unique[index], {
      businessName: vendor.businessName,
      legalName: vendor.legalName,
      delivery: vendor.delivery,
      deliveryFee: vendor.deliveryFee,
    });
  });

  return { defaultFee: settings.defaultDeliveryFee, vendors };
}

/** მიტანის ჯამი უკვე წაკითხულ პირობებზე. წმინდა გამოთვლა, ბაზას არ ეხება. */
export function quoteDelivery(
  items: CartItem[],
  city: string,
  terms: DeliveryTermsSnapshot
): DeliveryQuote {
  const vendorIds = [...new Set(items.map((item) => item.vendorId))];
  if (vendorIds.length === 0) return { lines: [], total: 0, unavailable: [] };

  const zone = zoneFor(city);

  const lines: DeliveryLine[] = vendorIds.map((vendorId) => {
    const itemsTotal = items
      .filter((item) => item.vendorId === vendorId)
      .reduce((sum, item) => sum + item.price * item.quantity, 0);

    const vendor = terms.vendors.get(vendorId);
    if (!vendor) {
      // უცნობი ვენდორი ნაგულისხმევზე ითვლება, როგორც სერვერზე
      return {
        vendorId,
        vendorName: "მაღაზია",
        legalName: "",
        itemsTotal,
        fee: terms.defaultFee,
        days: platformDeliveryDays(zone),
        daysExact: false,
      };
    }

    const days = deliveryDaysOf(vendor, zone);
    return {
      vendorId,
      vendorName: vendor.businessName,
      legalName: vendor.legalName ?? "",
      itemsTotal,
      fee: vendorDeliveryFee(vendor, zone, itemsTotal, terms.defaultFee),
      days: days.days,
      daysExact: days.exact,
    };
  });

  const unavailable = lines
    .filter((line) => line.fee === null)
    .map((line) => line.vendorName);

  if (unavailable.length > 0) return { lines, total: null, unavailable };

  const total = lines.reduce((sum, line) => sum + (line.fee ?? 0), 0);
  return { lines, total: Math.round(total * 100) / 100, unavailable: [] };
}

/**
 * კალათის მიტანა არჩეული ქალაქისთვის, ერთი გამოძახებით.
 *
 * checkout-ისთვისაა, სადაც რაოდენობა აღარ იცვლება. კალათა ორ ნაწილს ცალკე
 * იყენებს, რომ პლიუსზე დაჭერამ ახალი წაკითხვა არ დაჯდეს.
 */
export async function getDeliveryQuote(
  items: CartItem[],
  city: string
): Promise<DeliveryQuote> {
  const terms = await loadDeliveryTerms(items.map((item) => item.vendorId));
  return quoteDelivery(items, city, terms);
}
