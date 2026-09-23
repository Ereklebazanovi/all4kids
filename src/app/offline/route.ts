import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ==========================================================================
   ოფლაინ გვერდი.

   ამას ხედავს ის, ვინც აპლიკაცია ეკრანზე დაიდო და ლიფტში ან მეტროში
   გახსნა. მისი გარეშე ბრაუზერის საკუთარი „No internet" ჩნდება:
   ინგლისურად, დინოზავრით და აპლიკაციის ჩარჩოს გარეშე, ანუ ისე, თითქოს
   აპლიკაცია გატეხილიყო და არა ინტერნეტი გამქრალიყო.

   **რატომ არ არის ეს ჩვეულებრივი გვერდი.** თავიდან ის React-ის გვერდი
   იყო, `page.tsx`, დანარჩენების მსგავსად. ბრაუზერში კი გამოჩნდა, რომ
   სწორედ მაშინ არ მუშაობს, როცა საჭიროა: Next ყოველ მარშრუტს საკუთარ
   JS ნაწილს აძლევს, ეს ნაწილი კი ქსელის გარეშე არ ჩამოიტვირთება, და
   ჰიდრატაცია ვარდება. მომხმარებელი ოფლაინ გვერდის ნაცვლად „შეცდომას"
   ხედავდა. ანუ გვერდი, რომელიც ბანდლს ეყრდნობა, უსარგებლოა ზუსტად იმ
   მომენტში, როცა ბანდლი ვერ ჩამოიტვირთება.

   ამიტომ ის თვითკმარი დოკუმენტია: არც გარე სკრიპტი, არც გარე სტილი, არც
   შრიფტი. ერთადერთი, რაც სჭირდება, ქეშში მდებარე თავისივე HTML-ია.
   ინლაინ JS დასაშვებია, რადგან თავად HTML-თან ერთად ჩამოდის და
   დამატებით ქსელს არ ითხოვს.

   ფერები მაინც `globals.css`-იდან იკითხება და არა ხელით: იგივე ხერხი,
   რაც გაზიარების სურათზე. ტოკენის სახელის შეცვლისას ბილდი ხმამაღლა
   გაფუჭდება და არა ჩუმად.

   შრიფტი სისტემურია იმავე მიზეზით, რითაც წერილებში: ვებ-შრიფტის
   ჩამოტვირთვა ოფლაინში შეუძლებელია, სისტემურ შრიფტებს კი ქართული
   ასოები სამივე პლატფორმაზე აქვთ.
   ========================================================================== */

export const dynamic = "force-static";

async function tokens(): Promise<Map<string, string>> {
  const css = await readFile(
    join(process.cwd(), "src", "app", "globals.css"),
    "utf8"
  );

  const found = new Map<string, string>();
  for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    found.set(match[1], match[2]);
  }
  const page = css.match(/--page:\s*(#[0-9a-fA-F]{3,8})/);
  if (page) found.set("page", page[1]);
  return found;
}

export async function GET() {
  const palette = await tokens();

  const color = (name: string): string => {
    const value = palette.get(name);
    if (!value) {
      throw new Error(`ოფლაინ გვერდი: ტოკენი „${name}" globals.css-ში არ არის`);
    }
    return value;
  };

  const html = `<!doctype html>
<html lang="ka">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>კავშირი არ არის | all4kids.ge</title>
<style>
  html, body { margin: 0; height: 100%; }
  body {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: ${color("page")};
    color: ${color("gray-900")};
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    line-height: 1.6;
  }
  main { max-width: 420px; }
  .mark {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 10px;
    background: ${color("primary-600")};
    color: #ffffff;
    font-size: 30px;
    font-weight: 700;
  }
  h1 { margin: 20px 0 0; font-size: 26px; line-height: 1.25; }
  p { margin: 12px 0 0; color: ${color("gray-600")}; }
  button {
    margin-top: 24px;
    padding: 12px 24px;
    border: 0;
    border-radius: 8px;
    background: ${color("primary-600")};
    color: #ffffff;
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }
  button:hover { background: ${color("primary-700")}; }
  .brand { margin-top: 32px; font-size: 13px; color: ${color("gray-500")}; }
</style>
</head>
<body>
<main>
  <div class="mark">4</div>
  <h1>ინტერნეტთან კავშირი არ არის</h1>
  <p>გვერდის ჩვენებას ქსელი სჭირდება. შეამოწმეთ Wi-Fi ან მობილური ინტერნეტი და სცადეთ ხელახლა.</p>
  <button type="button" id="retry">ხელახლა ცდა</button>
  <p class="brand">all4kids.ge</p>
</main>
<script>
  /* location.reload() მარტო /offline-ს თავად ითხოვდა და არა იმ გვერდს,
     საიდანაც მომხმარებელი მოხვდა აქ: მისამართის ველში უკვე /offline
     წერია, და გადატვირთვა იმავე მისამართს იმეორებს. Service worker-მა
     თავდაპირველი მისამართი „from" querystring-ში ჩაატანა გადამისამართების
     დროს, აქ კი უკან, სწორედ იმ მისამართზე ვაბრუნებთ.

     new URL()-ით ვამოწმებთ, რომ დანიშნულება ჩვენივე დომენს ეკუთვნის:
     „from"-ს service worker წერს, მაგრამ /offline?from=... პირდაპირაც
     შეიძლება გაიხსნას, ისე რომ ეს პარამეტრი მომხმარებლის მიერ იყოს
     ჩასმული. */
  (function () {
    var from = new URLSearchParams(location.search).get("from");
    var destination = "/";
    if (from) {
      try {
        var resolved = new URL(from, location.origin);
        if (resolved.origin === location.origin) {
          destination = resolved.pathname + resolved.search + resolved.hash;
        }
      } catch (e) {}
    }
    document.getElementById("retry").addEventListener("click", function () {
      location.href = destination;
    });
  })();
</script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      /* ბრაუზერის ქეშს ეს გვერდი არ სჭირდება: მას service worker ინახავს
         და სწორედ ის აძლევს მომხმარებელს. */
      "Cache-Control": "no-store",
    },
  });
}
