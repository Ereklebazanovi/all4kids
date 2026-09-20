import "server-only";

import { adminAuth, adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";

/**
 * ამოწმებს Authorization: Bearer <idToken> ჰედერს.
 * აბრუნებს uid-ს ან null-ს, თუ ტოკენი არასწორია/არ არის.
 */
export async function getUidFromRequest(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(header.slice(7));
    return decoded.uid;
  } catch {
    return null;
  }
}

/**
 * ნამდვილი ანგარიში და არა სტუმარი.
 *
 * `getUidFromRequest` მხოლოდ იმას ამბობს, რომ ტოკენი ნამდვილია. ანონიმური
 * სესიის ტოკენიც ნამდვილია: `startGuestSession` ამ საიტზე განზრახ ჩართულია,
 * რადგან სტუმრად ყიდვას სწორედ ის ამუშავებს. ანუ „აქვს uid" და „აქვს
 * ანგარიში" ორი სხვადასხვა კითხვაა და მათი აღრევა ხვრელია.
 *
 * `users/{uid}` დოკუმენტის არსებობა სწორედ ის ზღვარია: სტუმარს ის არ აქვს
 * (`startGuestSession` მას განზრახ არ ქმნის, რადგან სტუმარს არც სახელი აქვს
 * და არც ელფოსტა), ხოლო რეგისტრაციაც და Google-იც მას `ensureUserDoc`-ით
 * ქმნის პირველივე შესვლაზე.
 *
 * იყენებს ის, ვისაც **ვინაობა** სჭირდება და არა მხოლოდ მფლობელი: ვენდორის
 * განაცხადი (ხელშეკრულება და ფულის მოძრაობა), დაფაზე განცხადება (საჯარო
 * ავტორი და ლიმიტი) და საკონტაქტო ნომრის გაცემა. შეკვეთა და ჯავშანი
 * პირიქით, სტუმარსაც ეკუთვნის და აქ არ ჩერდება.
 *
 * ანონიმური ტოკენი ბოტისთვის ისეთივე იაფია, როგორც არაფერი, ანუ ყველა
 * ლიმიტი, რომელიც uid-ზე ითვლება, მის გარეშე ერთი ახალი სესიით იშლება.
 */
export async function hasAccount(uid: string): Promise<boolean> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  return snap.exists;
}
