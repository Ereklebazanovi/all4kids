import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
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

export async function logout(): Promise<void> {
  await signOut(auth);
}

/** Firebase-ის შეცდომის კოდი → ქართული შეტყობინება */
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
    case "auth/network-request-failed":
      return "ქსელის შეცდომა, შეამოწმეთ ინტერნეტ-კავშირი";
    default:
      return "დაფიქსირდა შეცდომა, სცადეთ თავიდან";
  }
}
