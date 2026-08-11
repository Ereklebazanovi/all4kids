import Link from "next/link";
import { ImageOff } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import Stars from "@/components/reviews/Stars";
import { cn } from "@/lib/cn";
import { gel } from "@/lib/format";
import { photoTintFor } from "@/lib/photo-tint";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { Product } from "@/types";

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

        {/* რეიტინგი მხოლოდ მაშინ, როცა მართლა არსებობს. ცარიელი ვარსკვლავები
            ყველა ბარათზე იმას ეუბნება მშობელს, რომ არაფერი მოსწონთ, მაშინ
            როცა უბრალოდ ჯერ არავის უწერია. */}
        {product.ratingCount > 0 && (
          <p className="flex items-center gap-1">
            <Stars value={product.ratingAvg} size={12} />
            <span className="tnum text-xs text-gray-500">
              ({product.ratingCount})
            </span>
          </p>
        )}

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
