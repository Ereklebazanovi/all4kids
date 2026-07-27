import Link from "next/link";
import Image from "next/image";
import { GENDER_FILTERS } from "@/lib/taxonomy";
import { GENDER_FACES } from "@/lib/gender-faces";

/**
 * „ვისთვის" ვიტრინაზე და კატალოგის მენიუში.
 *
 * ასაკის რიგის წყვილია და მის ქვეშ დგას: მშობელი ჯერ ასაკს ირჩევს, მერე
 * ვისთვის. ორივე ერთსა და იმავე ბლოკშია, ცალკე სექციის გარეშე, რომ ვიტრინა
 * არ გაიზარდოს.
 */

export default function GenderPicker() {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
      <p className="shrink-0 font-display text-base font-semibold text-gray-900">
        ვისთვის?
      </p>

      <div className="flex flex-wrap gap-2 sm:gap-3">
        {GENDER_FILTERS.map((option) => (
          <Link
            key={option.value}
            href={`/products?gender=${option.value}`}
            className="group flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-4 ring-1 ring-gray-200 transition-all hover:-translate-y-0.5 hover:bg-primary-50 hover:shadow-sm hover:ring-primary-300"
          >
            {/* ფონი სახის უკან: ილუსტრაცია გამჭვირვალეა და თეთრ ჩიპზე
                კონტურის გარეშე ცურავდა. ღია წრე მას ადგილს აძლევს. */}
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 transition-colors group-hover:bg-white">
              <Image
                src={GENDER_FACES[option.value]}
                alt=""
                aria-hidden
                width={72}
                height={72}
                className="h-8 w-8 object-contain"
              />
            </span>
            <span className="text-sm font-medium text-gray-800 transition-colors group-hover:text-primary-800">
              {option.label}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
