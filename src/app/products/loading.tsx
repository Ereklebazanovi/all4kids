import { Container, Skeleton } from "@/components/ui/Surface";

/**
 * კატალოგის ჩატვირთვის მდგომარეობა.
 *
 * ეს არ არის მბრუნავი წრე შუა ეკრანზე. სქელეტონი იმავე ფორმას იმეორებს,
 * რაც ჩატვირთვის შემდეგ დადგება: გვერდის თავი, ფილტრების სვეტი, ბადე.
 * ასე გადასვლისას განლაგება არ ხტება და ლოდინიც უფრო მოკლედ აღიქმება,
 * რადგან თვალი უკვე ხედავს, სად რა გამოჩნდება.
 */
export default function Loading() {
  return (
    <>
      <div className="border-b border-gray-200 bg-white">
        <Container className="py-5 sm:py-6">
          <Skeleton className="h-3 w-40" />
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-10 w-full max-w-sm md:w-80" />
          </div>
        </Container>
      </div>

      <Container className="py-6 sm:py-8">
        <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
          <aside className="hidden lg:block">
            <div className="flex flex-col gap-6">
              {[0, 1, 2, 3].map((section) => (
                <div key={section} className="flex flex-col gap-2.5">
                  <Skeleton className="h-3 w-24" />
                  {[0, 1, 2].map((row) => (
                    <Skeleton key={row} className="h-4 w-full" />
                  ))}
                </div>
              ))}
            </div>
          </aside>

          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-9 w-36" />
            </div>

            {/* რვა ბარათი: ერთი ეკრანი კატალოგისა, ანუ ზუსტად ის, რაც
                ჩატვირთვის შემდეგ პირველად ჩანს */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((card) => (
                <div
                  key={card}
                  className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-0"
                >
                  <Skeleton className="aspect-square w-full rounded-none rounded-t-lg" />
                  <div className="flex flex-col gap-2 p-3.5 pt-1.5">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Container>
    </>
  );
}
