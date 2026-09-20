import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getUidFromRequest } from "@/lib/server/auth";
import { refreshCatalog } from "@/lib/server/cache";
import { isSuperAdmin } from "@/lib/server/roles";

/**
 * განყოფილების გარეკანი.
 *
 * კატეგორიის დანარჩენი რედაქტირება ბრაუზერში რჩება (`firestore.rules`
 * ადმინს ამას უშვებს), გარეკანი კი აქ გადმოვიდა ერთი კონკრეტული
 * მიზეზით: მთავარი გვერდი ქეშირებულია, ანუ ჩაწერას `refreshCatalog()`
 * უნდა მოჰყვეს, ქეშის ჭდის ჩამოგდება კი მხოლოდ სერვერზე შეიძლება.
 *
 * ამის გარეშე ადმინი ფოტოს ატვირთავდა, მთავარ გვერდზე ძველს დაინახავდა
 * და დაასკვნიდა, რომ ატვირთვა არ მუშაობს. იგივე მიზეზი, რის გამოც
 * მოდერაცია და ქოფირაითინგი უკვე სერვერზეა.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { categoryId, imageUrl } = (await request.json().catch(() => ({}))) as {
    categoryId?: string;
    imageUrl?: string;
  };

  if (!categoryId) {
    return NextResponse.json(
      { error: "კატეგორია მითითებული არ არის" },
      { status: 400 }
    );
  }

  const ref = adminDb.collection(COLLECTIONS.categories).doc(categoryId);
  if (!(await ref.get()).exists) {
    return NextResponse.json({ error: "კატეგორია ვერ მოიძებნა" }, { status: 404 });
  }

  /* ცარიელი მნიშვნელობა ველს **შლის** და არა ცარიელ სტრიქონს წერს.
     `getCategoryCovers` `imageUrl`-ის არსებობას ამოწმებს, ანუ ცარიელი
     სტრიქონი გარეკანს ცარიელ ბარათად დატოვებდა იმის ნაცვლად, რომ
     პროდუქტის ფოტოს დაებრუნებინა. */
  const value = imageUrl?.trim();
  await ref.update({
    imageUrl: value ? value : FieldValue.delete(),
  });

  refreshCatalog();

  return NextResponse.json({ ok: true });
}
