"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { User } from "@/types";

interface AuthContextValue {
  /** Firebase Auth-ის მომხმარებელი (null → არაა შესული) */
  firebaseUser: FirebaseUser | null;
  /** Firestore-ის users/{uid} პროფილი როლით */
  profile: User | null;
  /** true სანამ საწყისი მდგომარეობა დგინდება */
  loading: boolean;
  /**
   * სტუმარია: ყიდვა შეუძლია, ანგარიში კი არ შეუქმნია.
   *
   * ინტერფეისისთვის ის „შესულად" არ ითვლება: სახელი არ აქვს, პანელი არ
   * ეკუთვნის და ჰედერში „გასვლა" უაზრო იქნებოდა. მაგრამ შეკვეთები აქვს და
   * მათ ხედავს, რადგან uid ნამდვილია.
   */
  isGuest: boolean;
  /** ნამდვილი, შენახული ანგარიშით შესული */
  isSignedIn: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;
    let generation = 0;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      const current = ++generation;
      unsubProfile?.();
      unsubProfile = undefined;
      setProfile(null);
      setFirebaseUser(user);
      /* ახალი ნამდვილი ანგარიში თავის პროფილს ელოდება. სტუმრის სესია კი
         checkout-ის გაგზავნისას იქმნება, პროფილი მას არ აქვს, და `loading`
         ფორმას წამით ჩონჩხად აქცევდა სწორედ შეკვეთის გაგზავნის დროს. */
      setLoading(!!user && !user.isAnonymous);

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      // პროფილს ვუსმენთ live, როლის შეცვლა (მაგ. vendor-ად დამტკიცება) მაშინვე აისახება
      unsubProfile = onSnapshot(
        doc(db, COLLECTIONS.users, user.uid),
        (snap) => {
          if (current !== generation) return;
          setProfile(snap.exists() ? (snap.data() as User) : null);
          setLoading(false);
        },
        () => { if (current === generation) setLoading(false); }
      );
    });

    return () => {
      unsubProfile?.();
      unsubAuth();
    };
  }, []);

  const isGuest = firebaseUser?.isAnonymous === true;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        isGuest,
        isSignedIn: firebaseUser != null && !isGuest,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth უნდა გამოიძახოთ AuthProvider-ის შიგნით");
  return ctx;
}
