import "server-only";

import { adminAuth } from "@/lib/firebase/adminApp";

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
