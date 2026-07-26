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
  /** FCM push ტოკენები (მრავალი მოწყობილობა) */
  fcmTokens?: string[];
  createdAt: number;
  updatedAt: number;
}
