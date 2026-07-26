import Link from "next/link";
import { ImageOff } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import { cn } from "@/lib/cn";
import { gel } from "@/lib/format";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { Product } from "@/types";

/* ფოტოს გარეშე ბარათის ფონი.
   ერთი ნაცრისფერი ტონი იმას ნიშნავდა, რომ ბადეში რვა ერთნაირი ცარიელი
   კვადრატი ეწყო და გვერდი დაუმთავრებელი ჩანდა. ღია ტონები იმავე პალიტრიდან
   იმავე ცარიელ ადგილს ჰაეროვნად აჩვენებს.

   `mint` და `sale` აქ არ არის: მათი მნიშვნელობა სემანტიკურია (თანხა შემოვიდა,
   ფასდაკლება) და პროდუქტის ბარათზე ისინი სტატუსად წაიკითხებოდა. `berry`
   პირიქით, დიზაინ-სისტემაში მხოლოდ დეკორატიულია, ანუ სწორედ აქაურია. */
const photoTints = [
  "bg-primary-50 text-primary-300",
  "bg-secondary-50 text-secondary-300",
  "bg-accent-50 text-accent-400",
  "bg-berry-50 text-berry-300",
];

/* ტონი პროდუქტის id-ზეა მიბმული და არა ბადეში პოზიციაზე: ფილტრის შეცვლისას
   ან მეორე გვერდზე გადასვლისას ბარათმა ფერი არ უნდა იცვალოს. */
function photoTintFor(productId: string): string {
  let sum = 0;
  for (let i = 0; i < productId.length; i += 1) {
    sum = (sum * 31 + productId.charCodeAt(i)) % 9973;
  }
  return photoTints[sum % photoTints.length];
}

export default function ProductCard({
  product,
  vendorName,
}: {
  product: Product;
  /** მრავალვენდორიან კატალოგში მყიდველმა უნდა იცოდეს, ვისგან ყიდულობს */
  vendorName?: string;
}) {
  const hasSale = product.salePrice != null;
  const soldOut = product.stock === 0;
  const lowStock = !soldOut && product.stock <= 3;
  const age = ageRangeLabel(product.ageGroups);

  // ფასდაკლების პროცენტი კონკრეტულია, სიტყვა „ფასდაკლება" კი არაფერს ამბობს
  const discount = hasSale
    ? Math.round((1 - product.salePrice! / product.price) * 100)
    : 0;

  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white transition-all hover:border-gray-300 hover:shadow-md"
    >
      {/* ფოტოს არსებობისას ფონს მნიშვნელობა არ აქვს, სურათი მთლიანად ფარავს.
          ფოტოს გარეშე კი ეს ფონი ერთადერთი, რაც ჩანს, ამიტომ ის ღია ტონია. */}
      <div
        className={cn(
          "relative aspect-square overflow-hidden",
          product.images[0] ? "bg-gray-100" : photoTintFor(product.id)
        )}
      >
        {product.images[0] ? (
          <CloudImage
            src={product.images[0]}
            width={480}
            height={480}
            crop="fill"
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          /* ფოტოს გარეშე ბარათი გატეხილი არ უნდა ჩანდეს.
             აიქონს ფერს არ ვაძლევთ: ის მშობლის ტონს იმემკვიდრეობს, ანუ
             ფონთან ყოველთვის ერთ ოჯახშია. */
          <div className="flex h-full w-full items-center justify-center">
            <ImageOff size={28} strokeWidth={1.5} />
          </div>
        )}

        {discount > 0 && !soldOut && (
          <span className="tnum absolute left-2.5 top-2.5 rounded-full bg-sale-600 px-2.5 py-1 text-xs font-semibold text-white">
            -{discount}%
          </span>
        )}

        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70">
            <span className="label-caps rounded-full bg-gray-900 px-3 py-1.5 text-white">
              ამოიწურა
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        {vendorName && (
          <p className="truncate text-xs text-gray-500">{vendorName}</p>
        )}

        <p className="line-clamp-2 text-sm leading-snug text-gray-800 group-hover:text-primary-700">
          {product.name}
        </p>

        {age && (
          <p className="tnum mt-0.5 w-fit rounded-sm bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">
            {age}
          </p>
        )}

        <div className="mt-auto pt-1.5">
          <p className="tnum flex items-baseline gap-1.5">
            <span className="text-base font-semibold text-gray-900">
              {gel(hasSale ? product.salePrice! : product.price)}
            </span>
            {hasSale && (
              <s className="text-xs text-gray-400">{gel(product.price)}</s>
            )}
          </p>

          {lowStock && (
            <p className="tnum mt-1 text-xs font-medium text-accent-700">
              დარჩა {product.stock} ცალი
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
