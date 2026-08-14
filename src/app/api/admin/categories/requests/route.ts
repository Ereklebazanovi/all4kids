import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import {
  CategoryRequestError,
  resolveCategoryRequest,
} from "@/lib/server/categories";

/**
 * კატეგორიის მოთხოვნის დახურვა.
 *
 * სერვერზეა ერთი მიზეზით: ვენდორმა პასუხი უნდა გაიგოს. თვით კატეგორიის
 * შექმნა ადმინის პანელში რჩება, რადგან ის არავის არაფერს ატყობინებს.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { requestId, status } = (await request.json().catch(() => ({}))) as {
    requestId?: string;
    status?: string;
  };

  if (!requestId || (status !== "approved" && status !== "rejected")) {
    return NextResponse.json(
      { error: "მოთხოვნა ან პასუხი მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await resolveCategoryRequest(requestId, status);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CategoryRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("resolveCategoryRequest failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
