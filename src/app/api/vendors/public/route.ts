import { NextResponse } from "next/server";
import { PUBLIC_VENDOR_LIMIT, getPublicVendors } from "@/lib/server/vendors";

/**
 * მაღაზიების საჯარო ნაწილი: სახელი, მიტანის პირობები, ნომერი.
 *
 * ავტორიზაცია არ სჭირდება: კალათას შესვლამდეც სჭირდება მიტანის ფასი, და
 * ეს ველები მაღაზიის საჯარო გვერდზე ისედაც წერია. ბრაუზერი `vendors`-ს
 * პირდაპირ ვეღარ კითხულობს (j6-vendor V1), ეს ერთადერთი გზაა.
 */
export async function GET(request: Request) {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (ids.length === 0 || ids.length > PUBLIC_VENDOR_LIMIT) {
    return NextResponse.json(
      { error: "მაღაზიები მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json({ vendors: await getPublicVendors(ids) });
  } catch (error) {
    console.error("public vendors failed", error);
    return NextResponse.json(
      { error: "მაღაზიის მონაცემები ვერ ჩაიტვირთა. განაახლეთ გვერდი." },
      { status: 500 }
    );
  }
}
