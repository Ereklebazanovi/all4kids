import { brandMark } from "@/lib/server/brand-mark";

/* ==========================================================================
   მანიფესტის ხატულები მუდმივ მისამართზე.

   Next-ის `icon.tsx` კონვენცია ჩანართის ხატულას თავად აბამს, მაგრამ მას
   ჰეშიანი მისამართი აქვს (`/icon?abc123`), მანიფესტში კი მისამართი ხელით
   იწერება. ამიტომ ეს ცალკე მარშრუტია: `/icons/192` დღესაც და ხატვის
   შეცვლის შემდეგაც იგივე რჩება.

   `force-static` იმიტომ, რომ სურათი მუდმივია: ბილდზე ერთხელ იხატება და
   შემდეგ ფაილივით გაიცემა. ამის გარეშე თითოეული ინსტალაცია ხატვის
   მოთხოვნა იქნებოდა.
   ========================================================================== */

export const dynamic = "force-static";

/** რომელი ზომები არსებობს. სხვა მისამართი 404-ია და არა შემთხვევითი ზომა */
const SIZES: Record<string, { size: number; maskable?: boolean }> = {
  "192": { size: 192 },
  "512": { size: 512 },
  /* Android-ის ადაპტიური ფორმისთვის ცალკე ვარიანტი. მის გარეშე სისტემა
     ჩვეულებრივ ხატულას თეთრ ფონზე დებს და ლილისფერი კვადრატი პატარა
     ბარათად ჩანს მთელი ხატულის ნაცვლად. */
  maskable: { size: 512, maskable: true },
};

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size } = await params;
  const spec = SIZES[size];
  if (!spec) return new Response("ასეთი ზომა არ არსებობს", { status: 404 });

  return brandMark(spec);
}
