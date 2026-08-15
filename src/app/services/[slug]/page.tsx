import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, ImageOff, MapPin, Store, Users } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import BookingForm from "@/components/services/BookingForm";
import ServiceContacts from "@/components/services/ServiceContacts";
import ReviewList from "@/components/reviews/ReviewList";
import Stars from "@/components/reviews/Stars";
import { getServiceBySlug } from "@/lib/server/services-catalog";
import { getVendorPublic } from "@/lib/server/catalog";
import { getReviews } from "@/lib/server/reviews";
import { Container } from "@/components/ui/Surface";
import { breadcrumbJsonLd, serviceJsonLd } from "@/lib/jsonld";
import { ageRangeLabel } from "@/lib/taxonomy";
import { photoTintFor } from "@/lib/photo-tint";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);
  if (!service) return { title: "სერვისი ვერ მოიძებნა" };

  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const description = service.description.slice(0, 160);

  return {
    title: service.name,
    description,
    openGraph: {
      title: service.name,
      description,
      images: service.images[0]
        ? [
            `https://res.cloudinary.com/${cloud}/image/upload/w_1200,h_630,c_fill/${service.images[0]}`,
          ]
        : [],
    },
  };
}

export default async function ServicePage({ params }: Props) {
  const { slug } = await params;
  const service = await getServiceBySlug(slug);
  if (!service) notFound();

  const [vendor, reviews] = await Promise.all([
    getVendorPublic(service.vendorId),
    getReviews(service.id),
  ]);
  const ages = ageRangeLabel(service.ageGroups);

  /* შემსრულებლის რეკვიზიტები. სერვისი მშობელსა და ვენდორს შორის ხდება,
     ანუ მშობელმა უნდა იცოდეს, ვის ეკონტაქტება. */
  const vendorDetails: [string, string][] = [];
  if (vendor?.legalName) {
    vendorDetails.push([
      vendor.legalType === "individual"
        ? "შემსრულებელი (ფიზიკური პირი)"
        : "იურიდიული დასახელება",
      vendor.legalName,
    ]);
  }
  if (vendor?.taxId) {
    vendorDetails.push(["საიდენტიფიკაციო კოდი", vendor.taxId]);
  }

  return (
    <Container className="py-8">
      <JsonLd
        data={[
          serviceJsonLd(service, vendor),
          breadcrumbJsonLd([
            { name: "მთავარი", path: "/" },
            { name: "სერვისები", path: "/services" },
            { name: service.name, path: `/services/${service.slug}` },
          ]),
        ]}
      />

      <nav className="mb-6 flex items-center gap-1.5 text-sm text-gray-500">
        <Link href="/services" className="hover:text-gray-800">
          სერვისები
        </Link>
        <ChevronRight size={14} className="text-gray-300" />
        <span className="truncate text-gray-800">{service.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            {service.images[0] ? (
              <CloudImage
                src={service.images[0]}
                width={900}
                height={900}
                crop="fill"
                alt={service.name}
                priority
                className="aspect-square w-full object-cover"
              />
            ) : (
              <div
                className={`flex aspect-square w-full items-center justify-center ${photoTintFor(
                  service.id
                )}`}
              >
                <ImageOff size={56} strokeWidth={1.25} />
              </div>
            )}
          </div>

          {service.images.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {service.images.slice(1).map((image) => (
                <CloudImage
                  key={image}
                  src={image}
                  width={160}
                  height={160}
                  crop="fill"
                  alt=""
                  className="h-20 w-20 rounded-md border border-gray-200 object-cover"
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h1 className="font-display text-3xl leading-tight font-bold text-gray-900">
              {service.name}
            </h1>

            {service.ratingCount > 0 && (
              <a
                href="#shefasebebi"
                className="flex w-fit items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
              >
                <Stars value={service.ratingAvg} />
                <span className="tnum font-medium text-gray-900">
                  {service.ratingAvg}
                </span>
                <span className="tnum text-gray-500">
                  ({service.ratingCount})
                </span>
              </a>
            )}

            {/* ფასი ტექსტია, ამიტომ მის გვერდით ღიად წერია, რომ ეს
                საორიენტაციოა: რიცხვის სახით ჩვენება დაპირებას შექმნიდა,
                რომელსაც ვენდორი ყოველთვის ვერ შეასრულებს. */}
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="tnum text-3xl font-bold text-gray-900">
                {service.priceInfo}
              </span>
              <span className="text-sm text-gray-500">
                საორიენტაციო, თანხა ადგილზე იხდება
              </span>
            </div>

            <div className="flex flex-col gap-1.5 text-sm text-gray-700">
              <p className="flex items-start gap-1.5">
                <MapPin size={16} className="mt-0.5 shrink-0 text-gray-400" />
                <span>{service.cities.join(", ")}</span>
              </p>
              {ages && (
                <p className="flex items-center gap-1.5">
                  <Users size={16} className="shrink-0 text-gray-400" />
                  <span className="tnum">{ages}</span>
                </p>
              )}
            </div>
          </div>

          <BookingForm serviceId={service.id} serviceName={service.name} />

          {service.description && (
            <div className="flex flex-col gap-2 border-t border-gray-200 pt-6">
              <h2 className="font-display text-base font-semibold text-gray-900">
                აღწერა
              </h2>
              <p className="text-sm leading-relaxed whitespace-pre-line text-gray-700">
                {service.description}
              </p>
            </div>
          )}

          {vendor && (
            <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-secondary-50 text-secondary-600">
                  <Store size={18} />
                </span>
                <div>
                  <p className="label-caps text-gray-500">შემსრულებელი</p>
                  <p className="font-medium text-gray-900">
                    {vendor.businessName}
                  </p>
                </div>
              </div>

              {/* ღილაკები ცალკე რიგში და არა სახელის გვერდით: ერთი ნომერი
                  იქ ეტეოდა, ხუთი არხი კი მწკრივს ტეხს ვიწრო ეკრანზე. */}
              <ServiceContacts contacts={vendor.contacts} />

              {vendorDetails.length > 0 && (
                <dl className="grid gap-x-6 gap-y-2 border-t border-gray-200 pt-4 text-sm sm:grid-cols-[max-content_1fr]">
                  {vendorDetails.map(([label, value]) => (
                    <Fragment key={label}>
                      <dt className="text-gray-500">{label}</dt>
                      <dd className="text-gray-800">{value}</dd>
                    </Fragment>
                  ))}
                </dl>
              )}
            </div>
          )}

          <div id="shefasebebi" className="scroll-mt-24">
            <ReviewList
              reviews={reviews}
              ratingAvg={service.ratingAvg}
              ratingCount={service.ratingCount}
              targetType="service"
            />
          </div>
        </div>
      </div>
    </Container>
  );
}
