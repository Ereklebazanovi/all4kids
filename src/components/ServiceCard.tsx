import Link from "next/link";
import { ImageOff, MapPin } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import Stars from "@/components/reviews/Stars";
import { cn } from "@/lib/cn";
import { photoTintFor } from "@/lib/photo-tint";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { Service } from "@/types";

/** რამდენ ქალაქს ვწერთ სრულად, სანამ „და კიდევ N"-ზე გადავალთ */
const CITIES_SHOWN = 2;

export default function ServiceCard({
  service,
  vendorName,
}: {
  service: Service;
  vendorName?: string;
}) {
  const age = ageRangeLabel(service.ageGroups);
  const shown = service.cities.slice(0, CITIES_SHOWN);
  const rest = service.cities.length - shown.length;

  return (
    <Link
      href={`/services/${service.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white transition-all hover:border-gray-300 hover:shadow-md"
    >
      <div
        className={cn(
          "relative aspect-square overflow-hidden",
          service.images[0] ? "bg-gray-100" : photoTintFor(service.id)
        )}
      >
        {service.images[0] ? (
          <CloudImage
            src={service.images[0]}
            width={480}
            height={480}
            crop="fill"
            alt={service.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <ImageOff size={28} strokeWidth={1.5} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        {vendorName && (
          <p className="truncate text-xs text-gray-500">{vendorName}</p>
        )}

        <p className="line-clamp-2 text-sm leading-snug text-gray-800 group-hover:text-primary-700">
          {service.name}
        </p>

        <p className="flex items-center gap-1 text-xs text-gray-500">
          <MapPin size={11} className="shrink-0" />
          <span className="truncate">
            {shown.join(", ")}
            {rest > 0 && ` +${rest}`}
          </span>
        </p>

        {service.ratingCount > 0 && (
          <p className="flex items-center gap-1">
            <Stars value={service.ratingAvg} size={12} />
            <span className="tnum text-xs text-gray-500">
              ({service.ratingCount})
            </span>
          </p>
        )}

        {age && (
          <p className="tnum w-fit rounded-sm bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">
            {age}
          </p>
        )}

        {/* ფასი ტექსტია და შეიძლება გრძელი იყოს („30-დან 80₾-მდე, ჯგუფში 25₾").
            ერთ სტრიქონზე ვჭრით: ბარათი სიაშია და სიმაღლე ერთნაირი უნდა იყოს. */}
        <p className="tnum mt-auto truncate pt-1.5 text-base font-semibold text-gray-900">
          {service.priceInfo}
        </p>
      </div>
    </Link>
  );
}
