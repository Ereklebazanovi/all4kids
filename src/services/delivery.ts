import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getSettings } from "@/services/settings";
import type { CartItem, Vendor } from "@/types";

/**
 * კალათის მიტანის ჯამი, ვენდორების ინდივიდუალური ტარიფებით.
 *
 * ადრე კალათაც და checkout-იც პლატფორმის ნაგულისხმევ ტარიფს ამრავლებდა
 * ვენდორების რაოდენობაზე. სერვერი კი შეკვეთის შექმნისას თითოეულს ცალკე
 * ითვლის: `vendor.deliveryFee ?? settings.defaultDeliveryFee`.
 *
 * სანამ ყველა ვენდორი ნაგულისხმევზე იდგა, ორივე ერთსა და იმავე რიცხვს
 * იძლეოდა და შეცდომა არ ჩანდა. პირველივე ინდივიდუალური ტარიფი კი ნიშნავდა,
 * რომ მყიდველი ერთ ჯამს ხედავდა და სხვას იხდიდა.
 *
 * ერთადერთი წყარო სერვერია. ეს ფუნქცია იმავე წესს იმეორებს, რომ ეკრანზე
 * ნაჩვენები რიცხვი ჩამოჭრილს ემთხვეოდეს. თუ სერვერზე წესი შეიცვლება,
 * აქაც უნდა შეიცვალოს.
 *
 * ვენდორის პროფილი საჯაროდ იკითხება, ანუ დამატებით უფლება არ სჭირდება.
 * ხარჯი: თითო განსხვავებულ ვენდორზე ერთი წაკითხვა, კალათაში კი ისინი ცოტაა.
 */
export async function getDeliveryTotal(items: CartItem[]): Promise<number> {
  const vendorIds = [...new Set(items.map((item) => item.vendorId))];
  if (vendorIds.length === 0) return 0;

  const [settings, snaps] = await Promise.all([
    getSettings(),
    Promise.all(vendorIds.map((id) => getDoc(doc(db, COLLECTIONS.vendors, id)))),
  ]);

  const total = snaps.reduce((sum, snap) => {
    // წაშლილი ან უცნობი ვენდორი ნაგულისხმევზე ითვლება, როგორც სერვერზე
    const fee = snap.exists()
      ? ((snap.data() as Vendor).deliveryFee ?? settings.defaultDeliveryFee)
      : settings.defaultDeliveryFee;
    return sum + fee;
  }, 0);

  // ლარები, მცურავი წერტილის ცდომილების გარეშე
  return Math.round(total * 100) / 100;
}
