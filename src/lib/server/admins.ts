import "server-only";

import type { UserRecord } from "firebase-admin/auth";
import { adminAuth, adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  MAX_ADMIN_NAME,
  MIN_ADMIN_PASSWORD,
  type AdminGrantInput,
} from "@/lib/admin-input";
import { adminUids, notify } from "@/lib/server/notify";
import type { User } from "@/types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AdminGrantError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

async function nameOf(uid: string): Promise<string> {
  const snap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  const profile = snap.exists ? (snap.data() as User) : null;
  return profile?.displayName || profile?.email || "ადმინისტრატორი";
}

async function findAuthUser(email: string): Promise<UserRecord | null> {
  try {
    return await adminAuth.getUserByEmail(email);
  } catch (caught) {
    const code = (caught as { code?: string })?.code ?? "";
    if (code === "auth/user-not-found") return null;
    throw caught;
  }
}

/**
 * ადმინისტრატორის როლის მინიჭება ელფოსტით.
 *
 * ორი გზაა და ორივე ერთ ფორმაზე დგას. თუ ანგარიში არ არსებობს, ის აქ
 * იქმნება ადმინის მიერ მითითებული პაროლით. თუ არსებობს, მხოლოდ როლი
 * იცვლება და პაროლი **არა**: სხვისი პაროლის გადაწერა ნიშნავდა, რომ ადამიანი
 * საკუთარ ანგარიშს ვეღარ შეაღწევს, ადმინს კი მისი პაროლი ეცოდინება.
 *
 * მაღაზიის მფლობელს როლი არ ენიჭება. `approveVendor` როლს `vendor`-ზე
 * წერს, ანუ შემდეგი დამტკიცება ან აღდგენა ადმინს ჩუმად ჩამოაქვეითებდა, ჰედერი
 * კი ორ პანელს შორის მხოლოდ ერთს აჩვენებს.
 */
export async function grantAdmin(
  input: AdminGrantInput,
  grantedBy: string
): Promise<{ created: boolean }> {
  const email = input.email?.trim().toLowerCase() ?? "";
  const name = input.name?.trim().slice(0, MAX_ADMIN_NAME) ?? "";
  const password = input.password ?? "";

  if (!EMAIL_PATTERN.test(email)) {
    throw new AdminGrantError("ელფოსტის ფორმატი არასწორია. შეამოწმეთ მისამართი.");
  }

  const users = adminDb.collection(COLLECTIONS.users);
  const now = Date.now();
  const existing = await findAuthUser(email);
  let uid: string;
  let label: string;

  if (existing) {
    uid = existing.uid;
    if (existing.disabled) {
      throw new AdminGrantError(
        "ეს ანგარიში დაბლოკილია. ჯერ აღადგინეთ ის Firebase-ის კონსოლში.",
        409
      );
    }

    const [userSnap, vendorSnap] = await adminDb.getAll(
      users.doc(uid),
      adminDb.collection(COLLECTIONS.vendors).doc(uid)
    );
    const profile = userSnap.exists ? (userSnap.data() as User) : null;

    if (profile?.role === "superadmin") {
      throw new AdminGrantError("ეს ანგარიში უკვე ადმინისტრატორია.", 409);
    }
    if (profile?.role === "vendor" || vendorSnap.exists) {
      throw new AdminGrantError(
        "ამ ელფოსტაზე მაღაზიაა დარეგისტრირებული. ადმინისტრატორისთვის გამოიყენეთ სხვა ელფოსტა.",
        409
      );
    }

    if (profile) {
      await users.doc(uid).update({ role: "superadmin", updatedAt: now });
    } else {
      /* Auth-ში ანგარიში არის, დოკუმენტი კი არა: ასე რჩება, თუ წინა
         მცდელობა შექმნასა და ჩაწერას შორის ჩავარდა. */
      const user: User = {
        uid,
        email,
        displayName: existing.displayName ?? name,
        role: "superadmin",
        createdAt: now,
        updatedAt: now,
      };
      await users.doc(uid).set(user);
    }
    label = profile?.displayName || existing.displayName || name || email;
  } else {
    if (password.length < MIN_ADMIN_PASSWORD) {
      throw new AdminGrantError(
        `ამ ელფოსტით ანგარიში ჯერ არ არსებობს. მიუთითეთ პაროლი, მინიმუმ ${MIN_ADMIN_PASSWORD} სიმბოლო, რომლითაც ის პირველად შევა.`
      );
    }

    try {
      const record = await adminAuth.createUser({
        email,
        password,
        ...(name ? { displayName: name } : {}),
      });
      uid = record.uid;
    } catch (caught) {
      const code = (caught as { code?: string })?.code ?? "";
      if (code === "auth/email-already-exists") {
        throw new AdminGrantError(
          "ამ ელფოსტით ანგარიში ახლახან შეიქმნა. სცადეთ ხელახლა, როლი არსებულ ანგარიშს მიენიჭება.",
          409
        );
      }
      if (code === "auth/invalid-email") {
        throw new AdminGrantError("ელფოსტის ფორმატი არასწორია. შეამოწმეთ მისამართი.");
      }
      if (code === "auth/invalid-password") {
        throw new AdminGrantError(
          `პაროლი არ გამოდგება. გამოიყენეთ მინიმუმ ${MIN_ADMIN_PASSWORD} სიმბოლო.`
        );
      }
      throw caught;
    }

    const user: User = {
      uid,
      email,
      displayName: name,
      role: "superadmin",
      createdAt: now,
      updatedAt: now,
    };
    await users.doc(uid).set(user);
    label = name || email;
  }

  const grantorLabel = await nameOf(grantedBy);

  /* `adminUids` ახალ ადმინსაც აბრუნებს, რადგან როლი უკვე ჩაიწერა. მას
     ცალკე ტექსტი ეკუთვნის, ამიტომ სიიდან ამოდის. */
  const others = (await adminUids(20)).filter((adminUid) => adminUid !== uid);

  await notify([
    {
      uid,
      type: "admin.granted",
      title: "ადმინისტრატორის წვდომა",
      body: `თქვენს ანგარიშს მიენიჭა ადმინისტრატორის როლი. პანელი მენიუშია, „ადმინის პანელი". როლი მიანიჭა: ${grantorLabel}.`,
      href: "/admin",
    },
    ...others.map((adminUid) => ({
      uid: adminUid,
      type: "admin.granted" as const,
      title: "ახალი ადმინისტრატორი",
      body: `${label} (${email}) ახლა ადმინისტრატორია. როლი მიანიჭა: ${grantorLabel}. თუ ეს მოულოდნელია, შეამოწმეთ ადმინისტრატორების სია.`,
      href: "/admin/admins",
    })),
  ]);

  return { created: !existing };
}

/**
 * ადმინისტრატორის როლის ჩამორთმევა.
 *
 * საკუთარი როლის მოხსნა აკრძალულია, და ეს ერთი წესი ორ რამეს ფარავს:
 * შემთხვევით დაჭერას, რომელიც ადამიანს საკუთარ პანელს უკეტავს, და ბოლო
 * ადმინის გაქრობას. თუ მოხსნა მხოლოდ სხვისი შეიძლება, მომხსნელი ყოველთვის
 * რჩება, ანუ პანელი უპატრონოდ ვერასდროს დარჩება.
 *
 * ანგარიში არ იშლება, მხოლოდ როლი ეცვლება: შეკვეთები და ისტორია მასზე
 * შეიძლება ეწეროს. როლი მაშინვე მოქმედებს, რადგან ის ტოკენში არ ზის:
 * სერვერიც (`isSuperAdmin`) და პანელიც ყოველ ჯერზე დოკუმენტს კითხულობს.
 */
export async function revokeAdmin(uid: string, revokedBy: string): Promise<void> {
  if (!uid) throw new AdminGrantError("ადმინისტრატორი მითითებული არ არის.");
  if (uid === revokedBy) {
    throw new AdminGrantError(
      "საკუთარ როლს ვერ მოიხსნით. ამას სხვა ადმინისტრატორი აკეთებს.",
      409
    );
  }

  const ref = adminDb.collection(COLLECTIONS.users).doc(uid);
  const [userSnap, vendorSnap] = await adminDb.getAll(
    ref,
    adminDb.collection(COLLECTIONS.vendors).doc(uid)
  );
  const profile = userSnap.exists ? (userSnap.data() as User) : null;
  if (profile?.role !== "superadmin") {
    throw new AdminGrantError(
      "ეს ანგარიში უკვე აღარ არის ადმინისტრატორი. განაახლეთ გვერდი.",
      409
    );
  }

  /* კონსოლიდან დანიშნულ ადმინს მაღაზიაც შეიძლება ჰქონდეს. `customer`-ზე
     დაბრუნება მის მოქმედ მაღაზიას პანელს წაართმევდა. */
  const role: User["role"] =
    vendorSnap.exists && vendorSnap.data()?.status === "approved" ? "vendor" : "customer";
  await ref.update({ role, updatedAt: Date.now() });

  const label = profile.displayName || profile.email;
  const revokerLabel = await nameOf(revokedBy);
  const others = await adminUids(20);

  await notify([
    {
      uid,
      type: "admin.revoked",
      title: "ადმინისტრატორის წვდომა გაუქმდა",
      body: `თქვენს ანგარიშს ადმინისტრატორის როლი მოეხსნა. ანგარიში და მისი ისტორია ადგილზეა. როლი მოხსნა: ${revokerLabel}.`,
    },
    ...others.map((adminUid) => ({
      uid: adminUid,
      type: "admin.revoked" as const,
      title: "ადმინისტრატორს როლი მოეხსნა",
      body: `${label} (${profile.email}) აღარ არის ადმინისტრატორი. როლი მოხსნა: ${revokerLabel}.`,
      href: "/admin/admins",
    })),
  ]);
}
