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

/* firebase-admin → jwks-rsa → jose. jwks-rsa `require('jose')`-ს იძახებს,
   jose-ის ახალი ვერსია კი მხოლოდ ESM-ია. ლოკალურ Node-ზე ეს მუშაობს,
   სერვერლეს გარემოში კი ERR_REQUIRE_ESM-ით ვარდებოდა და ყოველი გვერდი
   500-ს აბრუნებდა. `package.json`-ის `overrides` jose-ს მე-4 ვერსიაზე
   აბრუნებს, რომელიც CommonJS-ია. jwks-rsa მისგან მხოლოდ importJWK-ს და
   exportSPKI-ს იყენებს, ორივე იქაც არსებობს.

   Storage არ იმპორტირდება: სურათებს Cloudinary ინახავს. */
export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);

export default adminApp;
