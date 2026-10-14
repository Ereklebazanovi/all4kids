import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";
import { getVendorOverview, VendorOverviewError } from "@/lib/server/vendor-overview";

/**
 * მაღაზიის გვერდი ადმინისთვის: ჩანაწერი, ფული, ნივთები, ბოლო შეკვეთები.
 *
 * სერვერზეა, რადგან ფულის ციფრი ზუსტად იმ ფუნქციით უნდა დაითვალოს, რითაც
 * გადარიცხვების სია და ვენდორის ფინანსები ითვლის (`getVendorPayoutSummary`).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }

  const { id } = await params;
  if (!id || id.includes("/")) {
    return NextResponse.json({ error: "მაღაზიის ბმული არასწორია" }, { status: 400 });
  }

  try {
    return NextResponse.json(await getVendorOverview(id));
  } catch (error) {
    if (error instanceof VendorOverviewError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("getVendorOverview failed", error);
    return NextResponse.json(
      { error: "მაღაზიის მონაცემები ვერ ჩაიტვირთა. სცადეთ ხელახლა." },
      { status: 500 }
    );
  }
}
