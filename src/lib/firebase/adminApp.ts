import "server-only";

import { initializeApp, getApps, getApp, cert, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const adminApp: App = getApps().length
  ? getApp()
  : initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        // Vercel-ის env-ში key ინახება \n escape-ებით, აქ ვაბრუნებთ ნამდვილ newline-ებად
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    });

/* firebase-admin Node 22-ს ან უფრო ახალს ითხოვს, რაც `package.json`-ის
   `engines`-შია ჩაწერილი. მიზეზი ისაა, რომ jwks-rsa `require('jose')`-ს
   იძახებს, jose კი მხოლოდ ESM-ია, და ასეთი require მხოლოდ Node 22.12-იდან
   მუშაობს. ძველ Node-ზე ყოველი სერვერული გვერდი ჩავარდება.

   Storage არ იმპორტირდება: სურათებს Cloudinary ინახავს. */
export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);

export default adminApp;
