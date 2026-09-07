import ProductCard from "@/components/ProductCard";
import { SectionHeading } from "@/components/ui/Surface";
import { getRelatedProducts, getVendorNames } from "@/lib/server/catalog";
import type { Product } from "@/types";

/* ==========================================================================
   მსგავსი ნივთები პროდუქტის გვერდის ბოლოში.

   სერვერული კომპონენტია და თავად კითხულობს: ასე პროდუქტის გვერდს ამ
   ბლოკის ლოგიკა საერთოდ არ ადგება და მოთხოვნებიც იქ ხდება, სადაც ისინი
   ეკრანზე ჩანს. `"use client"` აქ არასდროს უნდა გაჩნდეს, თორემ
   `src/lib/server/catalog.ts` ბრაუზერის შეკვრაში მოხვდებოდა.

   ბარათი ისეთივეა, როგორიც კატალოგში, და არა შემცირებული ვარიანტი:
   ერთი და იგივე ნივთი ორ ადგილას ორნაირად რომ გამოიყურება, მშობელი
   ფიქრობს, რომ ეს ორი სხვადასხვა რამაა.
   ========================================================================== */

export default async function RelatedProducts({
  product,
}: {
  product: Product;
}) {
  const related = await getRelatedProducts(product);

  /* არაფერი და არა ცარიელი ჩარჩო. სათაური „მსგავსი ნივთები" ცარიელ ბადეზე
     იმას ეუბნება მშობელს, რომ მაღაზიაში მეტი არაფერია. */
  if (related.length === 0) return null;

  /* სახელები მხოლოდ მაშინ იკითხება, როცა ბლოკი მართლა იხატება. ეს იგივე
     ქეშირებული სიაა, რომელსაც კატალოგი ისედაც კითხულობს, ანუ თბილ ქეშზე
     ის დამატებით არაფერს იხდის. */
  const vendorNames = await getVendorNames();

  return (
    <section className="mt-14 flex flex-col gap-5">
      <SectionHeading title="მსგავსი ნივთები" />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
        {related.map((item) => (
          <ProductCard
            key={item.id}
            product={item}
            vendorName={vendorNames.get(item.vendorId)}
          />
        ))}
      </div>
    </section>
  );
}
