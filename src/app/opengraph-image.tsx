import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ==========================================================================
   გაზიარების სურათი.

   როცა ვინმე ბმულს Facebook-ზე, Messenger-ში ან WhatsApp-ში აგზავნის, ეს
   სურათი ჩნდება. მის გარეშე ჩნდება ცარიელი ნაცრისფერი ოთხკუთხედი ან
   შემთხვევით არჩეული ფოტო გვერდიდან, და გაზიარებული ბმული გატეხილი
   ჩანს. ქართულ ბაზარზე გაზიარება ტრაფიკის ერთ-ერთი მთავარი წყაროა,
   ამიტომ ეს არ არის დეკორაცია.

   სურათი კოდიდან იხატება და არა ხელით მომზადებული ფაილიდან: ასე ის
   დიზაინ-სისტემას მიჰყვება და ფერის შეცვლისას ხელახლა არ უნდა დაიხატოს.
   ========================================================================== */

export const alt =
  "all4kids.ge, ქართული საბავშვო მარკეტპლეისი: შემოწმებული მაღაზიები, ერთი კალათა, ერთი გადახდა";

/** Facebook-ისა და Twitter-ის სტანდარტული პროპორცია (1.91:1) */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * ტოკენები `globals.css`-იდან.
 *
 * აქ hex-ს ხელით ვერ ჩავწერდი, მაგრამ Tailwind-ის კლასებიც არ მუშაობს:
 * სურათს სხვა ძრავა ხატავს და ის სტილების ფაილს საერთოდ ვერ ხედავს.
 * ამიტომ ერთადერთი წყარო მაინც `globals.css` რჩება, უბრალოდ ჩაწერის
 * მომენტში იკითხება. ტოკენის სახელის შეცვლისას აქ ხმამაღლა გაფუჭდება და
 * არა ჩუმად: სწორედ ეს არის აზრი.
 */
async function designTokens(): Promise<Map<string, string>> {
  const css = await readFile(
    join(process.cwd(), "src", "app", "globals.css"),
    "utf8"
  );

  const tokens = new Map<string, string>();
  for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    tokens.set(match[1], match[2]);
  }
  // გვერდის ფონი ცალკე ცვლადია და არა ფერების ოჯახის ნაწილი
  const page = css.match(/--page:\s*(#[0-9a-fA-F]{3,8})/);
  if (page) tokens.set("page", page[1]);

  return tokens;
}

export default async function Image() {
  const [regular, bold, kid, tokens] = await Promise.all([
    readFile(join(process.cwd(), "assets", "NotoSansGeorgian-400.ttf")),
    readFile(join(process.cwd(), "assets", "NotoSansGeorgian-700.ttf")),
    readFile(join(process.cwd(), "public", "illustrations", "kids", "kid-5.png")),
    designTokens(),
  ]);

  /* ტოკენი აუცილებლად უნდა არსებობდეს. ჩუმი „თუ არა, მაშინ შავი" აქ ცუდი
     იქნებოდა: სურათი აიწყობოდა, უბრალოდ არასწორი ფერებით, და ამას მხოლოდ
     მაშინ შევამჩნევდით, როცა ვინმე ბმულს გააზიარებდა. */
  const color = (name: string): string => {
    const value = tokens.get(name);
    if (!value) {
      throw new Error(
        `გაზიარების სურათი: ტოკენი „${name}" globals.css-ში ვერ მოიძებნა`
      );
    }
    return value;
  };

  const kidSrc = `data:image/png;base64,${kid.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#ffffff",
          fontFamily: "Noto Sans Georgian",
        }}
      >
        {/* მარცხენა სვეტი: ტექსტი */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "64px 0 64px 72px",
            width: 720,
          }}
        >
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              background: color("gray-100"),
              color: color("gray-700"),
              borderRadius: 999,
              padding: "10px 22px",
              fontSize: 24,
              letterSpacing: 1,
            }}
          >
            ქართული მარკეტპლეისი
          </div>

          {/* სათაური ორ სტრიქონად, ზუსტად ისე, როგორც მთავარ გვერდზე:
              გაზიარებული ბარათი და საიტი ერთსა და იმავეს უნდა ამბობდნენ. */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 28,
              fontSize: 62,
              fontWeight: 700,
              lineHeight: 1.15,
              color: color("gray-900"),
            }}
          >
            <span>ყველაფერი ბავშვებისთვის,</span>
            <span style={{ color: color("primary-600") }}>ერთ სივრცეში</span>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 26,
              fontSize: 30,
              lineHeight: 1.45,
              color: color("gray-600"),
              maxWidth: 600,
            }}
          >
            შემოწმებული ქართული მაღაზიები, ერთი კალათა, ერთი გადახდა
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 44,
              fontSize: 32,
              fontWeight: 700,
              color: color("secondary-700"),
            }}
          >
            all4kids.ge
          </div>
        </div>

        {/* მარჯვენა სვეტი: ილუსტრაცია ფენებზე.
            იგივე ხერხი, რაც ვიტრინაზე: სამი ზომის წრე ერთმანეთის უკან
            სიღრმეს იძლევა გრადიენტისა და ჩრდილის გარეშე, რომლებსაც ეს
            პროექტი განზრახ არიდებს. */}
        <div
          style={{
            display: "flex",
            position: "relative",
            width: 480,
            height: "100%",
            alignItems: "flex-end",
            justifyContent: "center",
            /* ილუსტრაცია კიდეს არ ეხება: Facebook და Messenger ბარათს
               სხვადასხვა პროპორციით ჭრიან და კიდეზე მდგარი ფიგურა
               ზოგან უფეხოდ გამოჩნდებოდა. */
            paddingBottom: 28,
            background: color("page"),
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 60,
              left: 90,
              width: 340,
              height: 340,
              borderRadius: 999,
              background: color("secondary-50"),
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: 28,
              left: 130,
              width: 260,
              height: 260,
              borderRadius: 999,
              background: color("secondary-100"),
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 96,
              right: 56,
              width: 26,
              height: 26,
              borderRadius: 999,
              background: color("accent-300"),
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: 120,
              left: 44,
              width: 38,
              height: 38,
              borderRadius: 999,
              background: color("berry-100"),
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={kidSrc}
            alt=""
            width={344}
            height={520}
            style={{ position: "relative" }}
          />
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Noto Sans Georgian", data: regular, style: "normal", weight: 400 },
        { name: "Noto Sans Georgian", data: bold, style: "normal", weight: 700 },
      ],
    }
  );
}
