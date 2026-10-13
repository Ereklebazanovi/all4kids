"use client";

import { CldImage } from "next-cloudinary";
import { ageRangeLabel, genderLabel } from "@/lib/taxonomy";
import { Notice } from "@/components/ui/Surface";
import type { Product, Service } from "@/types";

export default function ListingInspection({ listing, categoryName }: { listing: Product | Service; categoryName: string }) {
  const product = "price" in listing ? listing : null;
  return <details className="min-w-0 border-t border-gray-200 pt-3">
    <summary className="cursor-pointer text-sm font-medium text-secondary-700">სრული ინფორმაციის ნახვა</summary>
    <div className="mt-4 flex min-w-0 flex-col gap-4">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-gray-500">კატეგორია</dt><dd className="text-gray-900">{categoryName}</dd></div>
        <div><dt className="text-gray-500">ასაკი</dt><dd className="text-gray-900">{ageRangeLabel(listing.ageGroups) || "არ არის მითითებული"}</dd></div>
        {product && <>
          <div><dt className="text-gray-500">სქესი</dt><dd className="text-gray-900">{product.gender ? genderLabel(product.gender) : "არ არის მითითებული"}</dd></div>
          <div><dt className="text-gray-500">ბრენდი</dt><dd className="text-gray-900">{product.brand || "არ არის მითითებული"}</dd></div>
          <div><dt className="text-gray-500">კომერციული გარანტია</dt><dd className="tnum text-gray-900">{product.warrantyMonths ? `${product.warrantyMonths} თვე` : "არ არის მითითებული"}</dd></div>
        </>}
        <div><dt className="text-gray-500">საძიებო სიტყვები</dt><dd className="break-words text-gray-900">{listing.tags?.join(", ") || "არ არის მითითებული"}</dd></div>
      </dl>
      {product?.safetyWarning && <Notice tone="pending">უსაფრთხოება: {product.safetyWarning}</Notice>}
      <p className="break-words text-sm leading-relaxed whitespace-pre-wrap text-gray-700">{listing.description}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {listing.images.map((image, index) => <CldImage key={`${image}:${index}`} src={image} width={900} height={700} crop="fit" alt={`ფოტო ${index + 1}: ${listing.name}`} className="max-h-96 w-full rounded-md border border-gray-200 object-contain" />)}
      </div>
    </div>
  </details>;
}
