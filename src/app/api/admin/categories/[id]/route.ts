import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { CategoryError, deleteCategoryBranch } from "@/lib/server/categories";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) return NextResponse.json({ error: "კატეგორიების მართვას ადმინისტრატორის ანგარიში სჭირდება. შედით შესაბამისი ანგარიშით." }, { status: 403 });
  const { id } = await params;
  if (!id || id.includes("/")) return NextResponse.json({ error: "კატეგორიის ბმული არასწორია. განაახლეთ სია და სცადეთ ხელახლა." }, { status: 400 });
  try { await deleteCategoryBranch(id); return NextResponse.json({ ok: true }); }
  catch (error) {
    if (error instanceof CategoryError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("category deletion failed", error);
    return NextResponse.json({ error: "კატეგორია ვერ წაიშალა. სცადეთ ხელახლა." }, { status: 500 });
  }
}
