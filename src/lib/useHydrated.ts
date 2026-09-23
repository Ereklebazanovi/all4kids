"use client";

import { useSyncExternalStore } from "react";

/* გამოწერა, რომელიც არასდროს ირთვება.
   `useSyncExternalStore`-ს გამოწერა სავალდებულო არგუმენტად სჭირდება, აქ კი
   გარე წყარო არ არსებობს: პასუხი ერთხელ იცვლება, hydration-ის მომენტში, და
   ამას თავად React ამჩნევს. */
const neverChanges = () => () => {};

const onClient = () => true;
const onServer = () => false;

/**
 * გაიარა თუ არა გვერდმა hydration.
 *
 * კალათა `localStorage`-შია (იხ. `cartStore`), ანუ სერვერი მას ვერ ხედავს
 * და მისი HTML ყოველთვის ცარიელ კალათას აღწერს. თუ ბრაუზერი პირველსავე
 * რენდერში ნამდვილ რაოდენობას დახატავს, ეს hydration-ის შეუსაბამობაა და
 * React მთელ ხეს თავიდან ხატავს.
 *
 * აქამდე ეს `useState(false)` პლუს `useEffect(() => setMounted(true), [])`
 * იყო, ოთხ ფაილში გამეორებული. ეფექტიდან სინქრონული `setState` ზედმეტ
 * რენდერს იწვევს და `react-hooks/set-state-in-effect` სწორედ მას აჩერებდა.
 *
 * `useSyncExternalStore` იმავეს ეფექტის გარეშე აკეთებს: სერვერზე და
 * hydration-ის რენდერში `getServerSnapshot` აბრუნებს `false`-ს, ხოლო
 * hydration-ის დასრულებისთანავე React თავად ადარებს `getSnapshot`-ს და
 * ერთხელ ხელახლა ხატავს უკვე `true`-თი. ეტაპები იგივეა, ეფექტი აღარ არის.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(neverChanges, onClient, onServer);
}
