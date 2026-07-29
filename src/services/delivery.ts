import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getSettings } from "@/services/settings";
import { vendorDeliveryFee } from "@/lib/delivery";
import { zoneFor } from "@/lib/regions";
import type { CartItem, Vendor } from "@/types";

/** ერთი ვენდორის წილი კალათაში: ჯამი და მიტანა */
export interface DeliveryLine {
  vendorId: string;
  vendorName: string;
  itemsTotal: number;
  /** null → ამ ქალაქში არ ზიდავს */
  fee: number | null;
}

export interface DeliveryQuote {
  lines: DeliveryLine[];
  /** მიტანის ჯამი. null → ერთ-ერთი ვენდორი ამ ქალაქში არ ზიდავს */
  total: number | null;
  /** ვენდორები, რომლებიც არჩეულ ქალაქში არ ზიდავენ */
  unavailable: string[];
}

/**
 * კალათის მიტანა არჩეული ქალაქისთვის.
 *
 * წესი `@/lib/delivery`-შია და იმავე ფუნქციას სერვერიც იძახებს. ეს განზრახაა:
 * სანამ ის ორ ადგილას იწერებოდა, კალათა და სერვერი ერთ დღეს დაშორდნენ და
 * მყიდველი ერთ ჯამს ხედავდა, სხვას კი იხდიდა.
 *
 * ხარჯი: თითო განსხვავებულ ვენდორზე ერთი წაკითხვა.
 */
export async function getDeliveryQuote(
  items: CartItem[],
  city: string
): Promise<DeliveryQuote> {
  const vendorIds = [...new Set(items.map((item) => item.vendorId))];
  if (vendorIds.length === 0) {
    return { lines: [], total: 0, unavailable: [] };
  }

  const [settings, snaps] = await Promise.all([
    getSettings(),
    Promise.all(vendorIds.map((id) => getDoc(doc(db, COLLECTIONS.vendors, id)))),
  ]);

  const zone = zoneFor(city);

  const lines: DeliveryLine[] = vendorIds.map((vendorId, index) => {
    const snap = snaps[index];
    const itemsTotal = items
      .filter((item) => item.vendorId === vendorId)
      .reduce((sum, item) => sum + item.price * item.quantity, 0);

    if (!snap.exists()) {
      // უცნობი ვენდორი ნაგულისხმევზე ითვლება, როგორც სერვერზე
      return {
        vendorId,
        vendorName: "გამყიდველი",
        itemsTotal,
        fee: settings.defaultDeliveryFee,
      };
    }

    const vendor = snap.data() as Vendor;
    return {
      vendorId,
      vendorName: vendor.businessName,
      itemsTotal,
      fee: vendorDeliveryFee(vendor, zone, itemsTotal, settings.defaultDeliveryFee),
    };
  });

  const unavailable = lines
    .filter((line) => line.fee === null)
    .map((line) => line.vendorName);

  if (unavailable.length > 0) return { lines, total: null, unavailable };

  const total = lines.reduce((sum, line) => sum + (line.fee ?? 0), 0);
  return { lines, total: Math.round(total * 100) / 100, unavailable: [] };
}
