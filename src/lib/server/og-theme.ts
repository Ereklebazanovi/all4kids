import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ==========================================================================
   გაზიარების სურათების საერთო თემა.

   ეს ფაილი მაშინ გაჩნდა, როცა სურათი ორი გახდა: საიტის საერთო ბარათი და
   პროდუქტის ბარათი. ორივეს ერთი და იგივე ორი რამ სჭირდება, ფერები
   `globals.css`-იდან და ქართული შრიფტი, და ორივე ისეთია, რომ ასლი ჩუმად
   დაშორდებოდა ორიგინალს: ტოკენის სახელის შეცვლა ერთ სურათს გაასწორებდა,
   მეორეს კი გააფუჭებდა, თანაც მხოლოდ მაშინ დაგვანახებდა, როცა ვინმე ბმულს
   უკვე გააზიარებდა.

   ფერს Tailwind-ის კლასით ვერ ავიღებთ: სურათს სხვა ძრავა ხატავს და ის
   სტილების ფაილს საერთოდ ვერ ხედავს. ამიტომ ერთადერთი წყარო მაინც
   `globals.css` რჩება, უბრალოდ ხატვის მომენტში იკითხება.
   ========================================================================== */

const GLOBALS = join(process.cwd(), "src", "app", "globals.css");
const FONT_DIR = join(process.cwd(), "assets");

/**
 * ფერების ამომღები `globals.css`-იდან.
 *
 * აბრუნებს ფუნქციას და არა რუკას განზრახ: ასე არარსებულ ტოკენზე ხატვა
 * ხმამაღლა ჩავარდება. ჩუმი „თუ არა, მაშინ შავი" აქ ცუდი იქნებოდა, რადგან
 * სურათი მაინც აიწყობოდა, უბრალოდ არასწორი ფერებით, და ამას მხოლოდ მაშინ
 * შევამჩნევდით, როცა ბარათი უკვე სოციალურ ქსელშია.
 */
export async function ogColors(): Promise<(name: string) => string> {
  const css = await readFile(GLOBALS, "utf8");

  const tokens = new Map<string, string>();
  for (const match of css.matchAll(
    /--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})/g
  )) {
    tokens.set(match[1], match[2]);
  }

  // გვერდის ფონი ცალკე ცვლადია და არა ფერების ოჯახის ნაწილი
  const page = css.match(/--page:\s*(#[0-9a-fA-F]{3,8})/);
  if (page) tokens.set("page", page[1]);

  return (name: string) => {
    const value = tokens.get(name);
    if (!value) {
      throw new Error(
        `გაზიარების სურათი: ტოკენი „${name}" globals.css-ში ვერ მოიძებნა`
      );
    }
    return value;
  };
}

/**
 * ქართული შრიფტი ორ სისქეში, `ImageResponse`-ის ფორმატში.
 *
 * ლათინური შრიფტი აქ არ გამოდგება: ის ქართულ ასოებს ჩუმად სისტემურით
 * ჩაანაცვლებს და ბარათი გატეხილი გამოჩნდება. ორივე ფაილი შემოწმებულია
 * ლარის ნიშანზეც (₾), რომელსაც ფასი ატარებს.
 */
export async function ogFonts() {
  const [regular, bold] = await Promise.all([
    readFile(join(FONT_DIR, "NotoSansGeorgian-400.ttf")),
    readFile(join(FONT_DIR, "NotoSansGeorgian-700.ttf")),
  ]);

  return [
    {
      name: "Noto Sans Georgian",
      data: regular,
      style: "normal" as const,
      weight: 400 as const,
    },
    {
      name: "Noto Sans Georgian",
      data: bold,
      style: "normal" as const,
      weight: 700 as const,
    },
  ];
}
