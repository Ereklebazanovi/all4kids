"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, MapPin } from "lucide-react";
import { CITIES, OTHER_CITY } from "@/lib/regions";
import { servicesHref, type ServiceParams } from "@/lib/services-url";

/* „სხვა დასახლება" აქ არ ჩანს: ვენდორი ასეთ მნიშვნელობას ვერ ირჩევს, ანუ
   ფილტრში ის ყოველთვის ცარიელი იქნებოდა. */
const OPTIONS = CITIES.filter((city) => city !== OTHER_CITY);

/**
 * ქალაქი სია და არა ღილაკების რიგი: ოცდაათამდე ვარიანტი ჩიპებად მთელ ეკრანს
 * დაიკავებდა, არჩევა კი ერთჯერადია.
 */
export default function CitySelect({ current }: { current: ServiceParams }) {
  const router = useRouter();

  return (
    <div className="relative">
      <MapPin
        size={15}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
      />
      <select
        value={current.city ?? ""}
        onChange={(event) =>
          router.push(
            servicesHref(current, { city: event.target.value || undefined })
          )
        }
        aria-label="ქალაქი"
        className="h-9 appearance-none rounded-md border border-gray-300 bg-white pl-8 pr-8 text-sm text-gray-800 transition-colors hover:border-gray-500 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
      >
        <option value="">ყველა ქალაქი</option>
        {OPTIONS.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
      <ChevronDown
        size={15}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
      />
    </div>
  );
}
