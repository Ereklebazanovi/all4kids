import { NextResponse } from "next/server";
import type { AdminGrantInput } from "@/lib/admin-input";
import { AdminGrantError, grantAdmin, revokeAdmin } from "@/lib/server/admins";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";

/**
 * ადმინისტრატორის დამატება.
 *
 * სერვერზეა ორი მიზეზით: ანგარიშის შექმნა სხვისი სახელით მხოლოდ Admin
 * SDK-ს შეუძლია, ხოლო სხვა ადმინებს ამის შესახებ უნდა ეცნობოთ, სხვისთვის
 * შეტყობინების ჩაწერა კი ბრაუზერს არ შეუძლია.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as AdminGrantInput;

  try {
    const result = await grantAdmin(body, uid);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof AdminGrantError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("grantAdmin failed", error);
    return NextResponse.json(
      { error: "ადმინისტრატორის დამატება ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}

/** ადმინისტრატორის როლის ჩამორთმევა. ანგარიში რჩება. */
export async function DELETE(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { uid: target } = (await request.json().catch(() => ({}))) as { uid?: string };

  try {
    await revokeAdmin(target ?? "", uid);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AdminGrantError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("revokeAdmin failed", error);
    return NextResponse.json(
      { error: "როლის მოხსნა ვერ მოხერხდა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
