import type { DeliveryTerms, Vendor } from "@/types";
import type { DeliveryZone } from "@/lib/regions";

/* ==========================================================================
   მიტანის ფასის ერთადერთი წესი.

   ეს ფაილი განზრახ არ იმპორტავს არც `firebase-admin`-ს და არც კლიენტის
   SDK-ს: მას ორივე მხარე კითხულობს. ერთხელ უკვე დავიწვით იმაზე, რომ
   კალათა და სერვერი მიტანას სხვადასხვანაირად ითვლიდნენ და მყიდველი ერთ
   ჯამს ხედავდა, სხვას კი იხდიდა. სანამ წესი ორ ადგილას იწერება, ისინი
   ერთ დღეს აუცილებლად დაშორდებიან.
   ========================================================================== */

/** ვენდორის მიტანის პირობები, ძველ ჩანაწერებზეც მომუშავე */
function termsFor(
  vendor: Pick<Vendor, "delivery" | "deliveryFee">,
  platformDefault: number
): DeliveryTerms {
  if (vendor.delivery) return vendor.delivery;

  /* ძველი, ერთზონიანი ვენდორი: იმავე ტარიფით ზიდავს ყველგან. ეს არჩევანი
     უსაფრთხოა, რადგან პირობების შევსებამდე ვენდორი გაყიდვას არ კარგავს. */
  const flat = vendor.deliveryFee ?? platformDefault;
  return { tbilisi: flat, regions: flat, freeOver: null };
}

/**
 * რა უჯდება მყიდველს ამ ვენდორის მიტანა.
 *
 * `null` ნიშნავს, რომ ვენდორი ამ ზონაში არ ზიდავს. ეს არ არის ნული:
 * ნული უფასო მიტანაა, `null` კი უარი.
 */
export function vendorDeliveryFee(
  vendor: Pick<Vendor, "delivery" | "deliveryFee">,
  zone: DeliveryZone,
  itemsTotal: number,
  platformDefault: number
): number | null {
  const terms = termsFor(vendor, platformDefault);

  // უფასო მიტანის ზღვარი ზონაზე მაღლა დგას: ის გასაყიდი პირობაა
  if (terms.freeOver != null && itemsTotal >= terms.freeOver) return 0;

  const fee = zone === "tbilisi" ? terms.tbilisi : terms.regions;
  if (fee == null) {
    // თბილისზე `null` ნაგულისხმევს ნიშნავს, რეგიონებზე კი უარს
    return zone === "tbilisi" ? platformDefault : null;
  }
  return fee;
}

/** ზიდავს თუ არა ვენდორი ამ ზონაში */
export function deliversTo(
  vendor: Pick<Vendor, "delivery" | "deliveryFee">,
  zone: DeliveryZone,
  platformDefault: number
): boolean {
  return vendorDeliveryFee(vendor, zone, 0, platformDefault) !== null;
}
