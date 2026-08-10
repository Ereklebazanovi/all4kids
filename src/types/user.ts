/** მომხმარებლის როლი პლატფორმაზე */
export type UserRole = "customer" | "vendor" | "superadmin";

/** Firestore: users/{uid} */
export interface User {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  photoURL?: string;
  role: UserRole;
  /**
   * წაუკითხავი შეტყობინებების რაოდენობა.
   *
   * დენორმალიზებული განზრახ: პროფილს `AuthContext` `onSnapshot`-ით უსმენს,
   * ანუ ეს ციფრი უკვე ღია არხით მოდის და პანელის ყოველი გახსნა ახალ
   * წაკითხვას არ ამატებს. ცალკე დათვლა ყოველ გვერდზე ერთ აგრეგაციას მაინც
   * გადაიხდიდა, და ეს ზუსტად ის ხარჯია, რომელზეც `AGENTS.md` გვაფრთხილებს.
   *
   * იწერება მხოლოდ `src/lib/server/notify.ts`-ში და კლიენტიდან წაკითხვის
   * მონიშვნისას. არჩევითია, რადგან ველის დამატებამდე შექმნილ ანგარიშებს
   * არ აქვს.
   */
  unreadNotifications?: number;
  createdAt: number;
  updatedAt: number;
}
