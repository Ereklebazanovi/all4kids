import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);

/* ენა აქ ეწერება და არა ცალკეულ ნაკადში: `languageCode` თან სდევს
   `X-Firebase-Locale` სათაურს ყველა მოთხოვნაში, ანუ პაროლის აღდგენის
   სისტემური წერილიც და Google-ის ამომხტარი ფანჯარაც ერთსა და იმავე ენას
   ხედავენ. ერთ ადგილას დაყენებული სჯობს, თორემ ერთი ახალი ნაკადი ჩუმად
   ინგლისურად ილაპარაკებდა.

   `useDeviceLanguage()` განზრახ არ გამოიყენება: საიტი ქართულია და
   ინგლისურენოვან ტელეფონზე მყოფი ქართველი მომხმარებელი ქართულ წერილს
   უნდა იღებდეს, მოწყობილობის პარამეტრი აქ არჩევანი არ არის.

   წერილის ნამდვილი ტექსტი Firebase Console-ის შაბლონშია და არა კოდში:
   ეს ველი მხოლოდ ირჩევს, რომელი შაბლონი წავა. */
auth.languageCode = "ka";

export const db: Firestore = getFirestore(app);
export const storage: FirebaseStorage = getStorage(app);

export default app;
