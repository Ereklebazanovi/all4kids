import { Container, Skeleton } from "@/components/ui/Surface";

/**
 * პროდუქტის გვერდის ჩატვირთვა.
 *
 * სქელეტონი ორსვეტიან განლაგებას იმეორებს: მარცხნივ კვადრატული სურათი,
 * მარჯვნივ სახელი, ფასი და ღილაკი. ასე ჩატვირთვის დასრულებისას შიგთავსი
 * იმავე ადგილას ჩნდება და გვერდი არ ხტება.
 */
export default function Loading() {
  return (
    <Container className="py-6 sm:py-8">
      <Skeleton className="h-3 w-52" />

      <div className="mt-5 grid gap-10 lg:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-lg" />

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-9 w-4/5" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-4 w-24" />
          </div>

          <Skeleton className="h-12 w-full rounded-md" />

          <div className="flex flex-col gap-2 border-t border-gray-200 pt-6">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-2/3" />
          </div>

          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      </div>
    </Container>
  );
}
