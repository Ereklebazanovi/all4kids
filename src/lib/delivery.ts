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
 *
 * **ორი შემოწმების რიგი მნიშვნელოვანია და ერთხელ უკვე არასწორად იდგა.**
 * უფასო მიტანის ზღვარი ზონაზე მაღლა იყო, ანუ ვენდორი, რომელსაც
 * რეგიონებში საერთოდ არ დაჰქონდა, 310 ლარიან შეკვეთაზე გორში „უფასო
 * მიტანას" აბრუნებდა. კალათა ჩივილს არ აჩენდა და შეკვეთაც ჩვეულებრივ
 * იქმნებოდა, რადგან ამ ფუნქციას სერვერიც იძახებს, ვენდორს კი ხელში
 * რჩებოდა ამანათი, რომლის გაგზავნაც არ დაუპირებია.
 *
 * ჯერ „ზიდავს თუ არა" და მხოლოდ მერე „რამდენად". უფასო მიტანა ფასდაკლებაა
 * და არა ახალი მიმართულება.
 */
export function vendorDeliveryFee(
  vendor: Pick<Vendor, "delivery" | "deliveryFee">,
  zone: DeliveryZone,
  itemsTotal: number,
  platformDefault: number
): number | null {
  const terms = termsFor(vendor, platformDefault);
  const zoneFee = zone === "tbilisi" ? terms.tbilisi : terms.regions;

  /* რეგიონებზე `null` უარია, თბილისზე კი ნაგულისხმევი ტარიფი: თბილისში
     ყველა ზიდავს და ველი მხოლოდ ფასისთვის არსებობს. */
  if (zoneFee == null && zone === "regions") return null;

  // უფასო მიტანა მხოლოდ იქ, სადაც მიტანა საერთოდ ხდება
  if (terms.freeOver != null && itemsTotal >= terms.freeOver) return 0;

  return zoneFee ?? platformDefault;
}

/**
 * მაღაზიის მიტანის პირობები, ისე როგორც ისინი პროდუქტის გვერდზე ჩანს.
 *
 * ეს ჯამი არ არის და კონკრეტულ კალათას არ ეხება: ის უბრალოდ აცხადებს, სად
 * დადის მაღაზია და რა ფასად. ამიტომ `itemsTotal` ნულია და უფასო ზღვარი
 * ცალკე ბრუნდება, როგორც პირობა და არა როგორც უკვე მიღწეული ფასდაკლება.
 *
 * მიზეზი, რის გამოც ეს ეკრანზე გამოვიდა: ჩიხი მხოლოდ კალათაში ჩნდებოდა.
 * მშობელი ირჩევდა ნივთს, ავსებდა კალათას და მხოლოდ ბოლოს იგებდა, რომ ამ
 * მაღაზიას მის ქალაქში არაფერი მიაქვს.
 */
export function deliveryTermsOf(
  vendor: Pick<Vendor, "delivery" | "deliveryFee">,
  platformDefault: number
): { tbilisi: number; regions: number | null; freeOver: number | null } {
  const terms = termsFor(vendor, platformDefault);
  return {
    // თბილისზე უარი არ არსებობს, ანუ `null` აქ მხოლოდ ტიპისთვისაა
    tbilisi:
      vendorDeliveryFee(vendor, "tbilisi", 0, platformDefault) ?? platformDefault,
    regions: vendorDeliveryFee(vendor, "regions", 0, platformDefault),
    freeOver: terms.freeOver,
  };
}
