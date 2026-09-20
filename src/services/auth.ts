import {
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  verifyPasswordResetCode,
  confirmPasswordReset,
  linkWithCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { User } from "@/types";

/** ქმნის users/{uid} დოკუმენტს პირველი შესვლისას, თუ ჯერ არ არსებობს */
export async function ensureUserDoc(
  fbUser: FirebaseUser,
  overrides?: { displayName?: string }
): Promise<void> {
  const ref = doc(db, COLLECTIONS.users, fbUser.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return;

  const now = Date.now();
  const user: User = {
    uid: fbUser.uid,
    email: fbUser.email ?? "",
    displayName: overrides?.displayName ?? fbUser.displayName ?? "",
    role: "customer",
    createdAt: now,
    updatedAt: now,
    ...(fbUser.photoURL ? { photoURL: fbUser.photoURL } : {}),
  };
  await setDoc(ref, user);
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<void> {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: name });
  await ensureUserDoc(cred.user, { displayName: name });
}

export async function loginWithEmail(email: string, password: string): Promise<void> {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserDoc(cred.user);
}

export async function loginWithGoogle(): Promise<void> {
  const cred = await signInWithPopup(auth, new GoogleAuthProvider());
  await ensureUserDoc(cred.user);
}

/* ==========================================================================
   პაროლის აღდგენა, მეორე ნახევარი.

   წერილს **ჩვენი** სერვერი აგზავნის (`/api/auth/reset`), რადგან Firebase-ის
   საკუთარი წერილი უცხო დომენზე მიჰყავს ადამიანი ზუსტად იმ წამს, როცა ის
   ფიშინგზე ფიქრობს. სანაცვლოდ კოდის შემოწმება და პაროლის ჩაწერა ისევ
   Firebase-ის ორი ფუნქციაა: საკუთარი ტოკენი, საკუთარი ვადა და საკუთარი
   შენახვა აქ მხოლოდ წააგებდა.
   ========================================================================== */

/**
 * ბმულის კოდი ვარგისია?
 *
 * აბრუნებს იმ ელფოსტას, რომელსაც ეს კოდი ეკუთვნის. შემოწმება ფორმის
 * **ჩვენებამდე** ხდება და არა გაგზავნის შემდეგ: ვადაგასული ბმულის შემთხვევაში
 * ადამიანმა ახალი პაროლი ორჯერ რომ აკრიფოს და მერე გაიგოს, რომ ამაოდ, ეს
 * ზედმეტი ნაბიჯია იქ, სადაც ის ისედაც გაღიზიანებულია.
 */
export async function verifyResetCode(code: string): Promise<string> {
  return verifyPasswordResetCode(auth, code);
}

/**
 * ახალი პაროლის ჩაწერა და მაშინვე შესვლა.
 *
 * შესვლა იმიტომ, რომ ამ წამში ორივე ნაწილი ხელთ გვაქვს: ელფოსტა კოდიდან
 * ამოვიკითხეთ, პაროლი ადამიანმა ეს-ესაა აკრიფა. მისი შესვლის გვერდზე გაშვება
 * იმავე ორი ველის მეორედ შევსებას ნიშნავდა.
 */
export async function applyNewPassword(code: string, password: string): Promise<void> {
  const email = await verifyPasswordResetCode(auth, code);
  await confirmPasswordReset(auth, code, password);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserDoc(cred.user);
}

/**
 * სტუმრის სესია.
 *
 * რეგისტრაციის იძულება პირველ ყიდვამდე კონვერსიის დაკარგვის ყველაზე
 * საიმედო გზაა, და ჩვენ მისგან არაფერს ვიგებთ: სახელს, ტელეფონსა და
 * მისამართს checkout-ზე ისედაც ვკითხულობთ.
 *
 * ანონიმური ავტორიზაცია მყიდველს ნამდვილ uid-ს აძლევს ყოველგვარი ფორმის
 * გარეშე. ის ამას ვერც ხედავს, ჩვენთვის კი შეკვეთას ნამდვილი მფლობელი
 * აქვს: `firestore.rules` და „ჩემი შეკვეთები" უცვლელად მუშაობს.
 *
 * `users/{uid}` დოკუმენტი აქ განზრახ არ იქმნება: სტუმარს ჯერ არც სახელი
 * აქვს და არც ელფოსტა. ის შეიქმნება ანგარიშის შენახვისას.
 */
export async function startGuestSession(): Promise<FirebaseUser> {
  const cred = await signInAnonymously(auth);
  return cred.user;
}

/**
 * სტუმრის ანგარიშის შენახვა: ანონიმური სესია ნამდვილ ანგარიშად იქცევა.
 *
 * `linkWithCredential` uid-ს არ ცვლის, ანუ ყიდვის ისტორია ადგილზე რჩება.
 * სწორედ ამიტომ ვიყენებთ ანონიმურ სესიას და არა ცალკე „სტუმრის შეკვეთის"
 * მოდელს: შენახვა ერთი ნაბიჯია და არაფერი გადმოსატანი არ არის.
 *
 * შეთავაზება ყიდვის შემდეგ დგას და არა მის წინ: სწორედ იმ წამს არის
 * ადამიანი კმაყოფილი და მოტივაცია მაქსიმალური.
 */
export async function saveGuestAccount(
  name: string,
  email: string,
  password: string
): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error("სესია ვერ მოიძებნა");

  const credential = EmailAuthProvider.credential(email, password);
  const linked = await linkWithCredential(current, credential);
  await updateProfile(linked.user, { displayName: name });
  await ensureUserDoc(linked.user, { displayName: name });
}

export async function logout(): Promise<void> {
  await signOut(auth);
}

/**
 * Firebase-ის შეცდომის კოდი → ქართული შეტყობინება.
 *
 * ახალი კოდის დამატება აქ სავალდებულოა და არა სასურველი. `default`-ის
 * ზოგადი ტექსტი კონფიგურაციის შეცდომას ზუსტად ისევე გამოიყურება, როგორც
 * არასწორად აკრეფილ პაროლს, და სწორედ ამან დამალა `auth/unauthorized-domain`
 * იმ დღიდან, როცა საიტი საკუთარ დომენზე გადავიდა: Google-ით შესვლა
 * ცოცხალ საიტზე არ მუშაობდა, ეკრანზე კი ეწერა „სცადეთ თავიდან", ანუ
 * ხარვეზი მომხმარებლის შეცდომად ითვლებოდა.
 */
export function authErrorMessage(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : "";
  switch (code) {
    case "auth/email-already-in-use":
      return "ამ ელფოსტით მომხმარებელი უკვე არსებობს";
    case "auth/invalid-email":
      return "ელფოსტის ფორმატი არასწორია";
    case "auth/weak-password":
      return "პაროლი სუსტია, მინიმუმ 6 სიმბოლო გამოიყენეთ";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "ელფოსტა ან პაროლი არასწორია";
    case "auth/too-many-requests":
      return "ძალიან ბევრი მცდელობა, სცადეთ მოგვიანებით";
    case "auth/popup-closed-by-user":
      return "ავტორიზაციის ფანჯარა დაიხურა, სცადეთ თავიდან";
    /* ეს ორი კონფიგურაციის ხარვეზია და არა მომხმარებლისა, ამიტომ ტექსტი
       მას ბრალს არ სდებს და გამოსავალს აძლევს: ელფოსტა და პაროლი მაშინაც
       მუშაობს, როცა Google გამორთულია ან დომენი ნებადართული არ არის. */
    case "auth/unauthorized-domain":
      return "Google-ით შესვლა ამ მისამართიდან დაბლოკილია. შედით ელფოსტითა და პაროლით, ხარვეზს მოვაგვარებთ.";
    case "auth/operation-not-allowed":
      return "ავტორიზაციის ეს გზა ამჟამად გამორთულია. შედით ელფოსტითა და პაროლით.";
    case "auth/popup-blocked":
      return "ბრაუზერმა ავტორიზაციის ფანჯარა დაბლოკა. დაუშვით ამომხტარი ფანჯრები ამ საიტისთვის და სცადეთ თავიდან.";
    /* ორი ფანჯარა ერთდროულად: ჩვეულებრივ ორჯერ დაჭერის შედეგია, ანუ
       შეცდომა კი არა, გასაგებად სათქმელი ამბავია. */
    case "auth/cancelled-popup-request":
      return "წინა მცდელობა შეწყდა. დააჭირეთ ღილაკს კიდევ ერთხელ.";
    case "auth/account-exists-with-different-credential":
      return "ამ ელფოსტით ანგარიში სხვა ხერხით შეიქმნა. შედით ელფოსტითა და პაროლით.";
    case "auth/credential-already-in-use":
      return "ამ ელფოსტით ანგარიში უკვე არსებობს. გაიარეთ შესვლა.";
    case "auth/requires-recent-login":
      return "უსაფრთხოებისთვის შედით ხელახლა და სცადეთ თავიდან";
    case "auth/network-request-failed":
      return "ქსელის შეცდომა, შეამოწმეთ ინტერნეტ-კავშირი";
    /* აღდგენის ბმულის სამი მდგომარეობა. ისინი ახლა **ჩვენს** გვერდზე
       ჩნდება და არა Firebase-ისაზე, ანუ ქართული ტექსტი მათზე ისევე
       სავალდებულოა, როგორც პაროლის შეცდომაზე. ორივე პირველი ერთ რამეს
       ნიშნავს ადამიანისთვის: ეს ბმული აღარ ვარგა, ახალი სთხოვე. */
    case "auth/expired-action-code":
      return "ბმულს ვადა გაუვიდა. მოითხოვეთ ახალი ბმული.";
    case "auth/invalid-action-code":
      return "ბმული არასწორია ან უკვე გამოყენებულია. მოითხოვეთ ახალი ბმული.";
    case "auth/user-disabled":
      return "ანგარიში დაბლოკილია. დაგვიკავშირდით.";
    default:
      return "დაფიქსირდა შეცდომა, სცადეთ თავიდან";
  }
}
