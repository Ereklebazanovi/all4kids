import "server-only";

import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ==========================================================================
   აპლიკაციის ხატულა.

   ერთი ხატვა, სამი დანიშნულება: ბრაუზერის ჩანართი, iOS-ის ეკრანი და
   მანიფესტში ჩაწერილი 192/512. სამივე ერთნაირად უნდა გამოიყურებოდეს,
   თორემ დაინსტალირებული აპლიკაცია და საიტი ორ სხვადასხვა პროდუქტად
   აღიქმება.

   იხატება კოდიდან და არა მზა ფაილიდან, იმავე მიზეზით, რითაც გაზიარების
   სურათი: ასე ის დიზაინ-სისტემას მიჰყვება. ფერები `globals.css`-იდან
   იკითხება ხატვის მომენტში, რადგან ამ ძრავას სტილების ფაილი არ ესმის,
   ხოლო ხელით ჩაწერილი hex პირველივე ბრენდის შესწორებაზე დაშორდებოდა.

   ნიშანი „4"-ია. ეს ერთადერთი სიმბოლოა, რომელიც სახელწოდებას
   (all**4**kids) ცალკე აღებულიც კი ამოაცნობინებს: ასოებიანი ლოგო
   48 პიქსელზე უბრალოდ ლაქად იქცევა.
   ========================================================================== */

/**
 * maskable ხატულის უსაფრთხო ზონა.
 *
 * Android ხატულას თავისი ფორმით ჭრის (წრე, კვადრატი, squircle), და
 * გარანტირებულად ჩანს მხოლოდ ცენტრალური წრე დიამეტრით 80%. ამიტომ
 * maskable ვარიანტში ციფრი უფრო პატარაა: სხვა შემთხვევაში მისი კუთხეები
 * ტელეფონის მიხედვით მოიჭრებოდა.
 */
const MASKABLE_SCALE = 0.62;
const PLAIN_SCALE = 0.78;

async function primaryColor(): Promise<string> {
  const css = await readFile(
    join(process.cwd(), "src", "app", "globals.css"),
    "utf8"
  );
  const match = css.match(/--color-primary-600:\s*(#[0-9a-fA-F]{3,8})/);
  /* ჩუმი ნაგულისხმევი აქ არ არის: ხატულა აიწყობოდა არასწორი ფერით და ამას
     მხოლოდ მაშინ შევამჩნევდით, როცა ვინმე აპლიკაციას ეკრანზე დაიდებდა. */
  if (!match) {
    throw new Error(`ხატულა: ტოკენი „primary-600" globals.css-ში ვერ მოიძებნა`);
  }
  return match[1];
}

export interface MarkOptions {
  size: number;
  /** Android-ის ფორმაზე მორგებული ვარიანტი: ციფრი უფრო შიგნით დგას */
  maskable?: boolean;
  /** კუთხის მომრგვალება. iOS თავად ამრგვალებს, ანუ იქ ნული სჭირდება */
  radius?: number;
}

export async function brandMark({
  size,
  maskable = false,
  radius,
}: MarkOptions): Promise<ImageResponse> {
  const [bold, background] = await Promise.all([
    readFile(join(process.cwd(), "assets", "NotoSansGeorgian-700.ttf")),
    primaryColor(),
  ]);

  const scale = maskable ? MASKABLE_SCALE : PLAIN_SCALE;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background,
          borderRadius: radius ?? 0,
          color: "#ffffff",
          fontFamily: "Noto Sans Georgian",
          fontWeight: 700,
          fontSize: size * scale,
          /* ციფრი ოპტიკურად ოდნავ მაღლა დგას საკუთარი ბაზისური ხაზის
             გამო, ამიტომ სიმაღლეზე მცირე კომპენსაცია. */
          lineHeight: 1,
          paddingBottom: size * 0.04,
        }}
      >
        4
      </div>
    ),
    {
      width: size,
      height: size,
      /* შრიფტი ცალკე გადაეცემა და არა CSS-ით: ამ ძრავას სისტემის შრიფტები
         არ აქვს და ციფრი სხვა შემთხვევაში ცარიელ ოთხკუთხედად დაიხატებოდა. */
      fonts: [
        {
          name: "Noto Sans Georgian",
          data: bold,
          style: "normal",
          weight: 700,
        },
      ],
    }
  );
}
