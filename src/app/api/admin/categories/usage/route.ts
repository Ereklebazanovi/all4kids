import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { countCategoryUsage } from "@/lib/server/categories";

export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) return NextResponse.json({ error: "კატეგორიების მართვას ადმინისტრატორის ანგარიში სჭირდება. შედით შესაბამისი ანგარიშით." }, { status: 403 });
  const { categoryIds } = await request.json().catch(() => ({}));
  if (!Array.isArray(categoryIds) || !categoryIds.length || categoryIds.length > 450 || categoryIds.some((id) => typeof id !== "string" || !id || id.includes("/"))) {
    return NextResponse.json({ error: "აირჩიეთ კატეგორია და სცადეთ ხელახლა." }, { status: 400 });
  }
  try { return NextResponse.json({ count: await countCategoryUsage([...new Set<string>(categoryIds)]) }); }
  catch (error) {
    console.error("category usage failed", error);
    return NextResponse.json({ error: "კატეგორიის გამოყენება ვერ შემოწმდა. სცადეთ ხელახლა." }, { status: 500 });
  }
}
