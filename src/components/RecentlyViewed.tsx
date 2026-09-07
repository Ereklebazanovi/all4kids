"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { ImageOff } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import { SectionHeading } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { gel } from "@/lib/format";
import { photoTintFor } from "@/lib/photo-tint";
import {
  RECENT_SHOW,
  readRecent,
  rememberRecent,
  serverRecent,
  subscribeToRecent,
  type RecentProduct,
} from "@/lib/recent-products";

/* ==========================================================================
   ბოლოს ნანახი ნივთები.

   ორ საქმეს აკეთებს ერთდროულად: იმახსოვრებს ამ ნივთს და აჩვენებს წინებს.
   ცალკე „ჩამწერი" კომპონენტი ზედმეტი იქნებოდა, რადგან ორივე ერთსა და
   იმავე გვერდზე დგას და ერთსა და იმავე მონაცემს ეხება.

   სია `useSyncExternalStore`-ით მოდის და არა ეფექტში `setState`-ით: ეს
   ბრაუზერის მეხსიერებაა, ანუ გარე მდგომარეობა, და React-ს ზუსტად ამისთვის
   აქვს ეს ჰუკი. ეფექტში მხოლოდ ჩაწერა რჩება.

   რიგს მნიშვნელობა არ აქვს და ეს განზრახ ასეა: ჩაწერის შემდეგ სიაში
   მიმდინარე ნივთიც ჩნდება, მაგრამ ის ისედაც ამოიჭრება id-ით. ასე
   კომპონენტი არ არის დამოკიდებული იმაზე, ჩაწერამდე წაიკითხა თუ შემდეგ.

   პროპები ცალკეული ველებია და არა ერთი ობიექტი: ობიექტი ეფექტის
   დამოკიდებულებაში ყოველ რენდერზე ახალი იქნებოდა.

   პირველ დახატვაზე სია ცარიელია და კომპონენტი არაფერს აბრუნებს. ეს
   ჰიდრატაციის მოთხოვნაა და არა დაუდევრობა: `localStorage` სერვერზე არ
   არსებობს, ანუ სერვერისა და ბრაუზერის პირველი დახატვა უნდა ემთხვეოდეს.
   ========================================================================== */

export default function RecentlyViewed({
  id,
  slug,
  name,
  price,
  salePrice,
  image,
}: RecentProduct) {
  const history = useSyncExternalStore(
    subscribeToRecent,
    readRecent,
    serverRecent
  );

  useEffect(() => {
    rememberRecent({ id, slug, name, price, salePrice, image });
  }, [id, slug, name, price, salePrice, image]);

  /* მიმდინარე ნივთი საკუთარივე „ბოლოს ნანახში" არ უნდა იდგეს: მშობელი იმ
     გვერდის ბმულს დაინახავდა, რომელზეც უკვე დგას. */
  const items = history
    .filter((item) => item.id !== id)
    .slice(0, RECENT_SHOW);

  if (items.length === 0) return null;

  return (
    <section className="mt-14 flex flex-col gap-5">
      <SectionHeading title="ბოლოს ნანახი" />

      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {items.map((item) => (
          <Link
            key={item.id}
            href={`/products/${item.slug}`}
            className="group flex flex-col gap-1.5"
          >
            <div
              className={cn(
                "overflow-hidden rounded-lg border border-gray-200",
                item.image ? "bg-gray-100" : photoTintFor(item.id)
              )}
            >
              {item.image ? (
                <CloudImage
                  src={item.image}
                  width={240}
                  height={240}
                  crop="fill"
                  alt={item.name}
                  className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center">
                  <ImageOff size={22} strokeWidth={1.5} />
                </div>
              )}
            </div>

            <p className="line-clamp-2 text-xs leading-snug text-gray-700 transition-colors group-hover:text-primary-700">
              {item.name}
            </p>

            {/* მარაგი და შეფასება აქ განზრახ არ წერია: იხილეთ
                `src/lib/recent-products.ts`, სადაც ეს არჩევანი ახსნილია. */}
            <p className="tnum text-sm font-semibold text-gray-900">
              {gel(item.salePrice ?? item.price)}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
