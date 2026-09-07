import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getProductCardBySlug } from "@/lib/server/catalog";
import { ogColors, ogFonts } from "@/lib/server/og-theme";
import { gel } from "@/lib/format";
import { ageRangeLabel } from "@/lib/taxonomy";

/* ==========================================================================
   პროდუქტის გაზიარების ბარათი.

   საიტის საერთო ბარათი უკვე იყო, ანუ ყველა გაზიარებული ნივთი ერთსა და
   იმავე ზოგად სურათს აჩენდა: ბმულს რომ უყურებდი, ვერ ხვდებოდი, კაბაზეა
   თუ ეტლზე. ქართულ ბაზარზე Facebook და Messenger პირველი არხია, ანუ ეს
   ბარათი ხშირად პირველია, რასაც მშობელი საიტისგან საერთოდ ხედავს.

   რატომ დახატული ბარათი და არა უბრალოდ ფოტო: მარტო ფოტო არც ფასს ამბობს
   და არც სახელს, თანაც კვადრატული სურათი 1.91:1 ბარათში ჩასმისას კიდეებზე
   ეჭრება. აქ ფოტოს ცალკე სვეტი აქვს და ტექსტი მის გვერდით დგას.

   რა არ წერია ბარათზე და რატომ: მარაგი. ეს სურათი საათით ქეშირდება (და
   თავად სოციალური ქსელი მას გაცილებით დიდხანს ინახავს), ანუ „მარაგშია"
   იმ დროსაც იდგებოდა, როცა ნივთი უკვე გაყიდულია. ფოტო, სახელი, ასაკი და
   ფასი ასე სწრაფად არ ბერდება.
   ========================================================================== */

export const alt = "ნივთი all4kids.ge-ზე: ფოტო, დასახელება და ფასი";

/** Facebook-ისა და Twitter-ის სტანდარტული პროპორცია (1.91:1) */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* `export const revalidate` აქ განზრახ არ წერია და ეს გამოცდილებაა:
   `firebase-admin` Next-ისთვის არაქეშირებული მონაცემია, ანუ მარშრუტი
   ისედაც დინამიური რჩება და ექსპორტი ჩუმად უქმდება. ქეში მონაცემის
   დონეზეა (`getProductCardBySlug`), სადაც ის ყველა ინსტანციისთვის საერთოა
   და კატალოგის ჭდეს ატარებს. */

/** ფოტოს სვეტის სიგანე ბარათზე */
const PHOTO_COLUMN = 500;

/** სახელის ჭერი: სამ სტრიქონზე მეტი ბარათის სიმაღლეს სცდება */
const NAME_CAP = 62;

const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

function clamp(text: string, max: number): string {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * ფოტო data URI-ად.
 *
 * ხატვის ძრავას სურათი ბაიტებად სჭირდება, ამიტომ Cloudinary-დან თავად
 * ვიღებთ. `f_jpg` ცხადად წერია და არა `f_auto`: ეს უკანასკნელი ბრაუზერს
 * უყურებს, აქ კი ბრაუზერი არ არის, webp ან avif კი ამ ძრავამ შეიძლება
 * საერთოდ ვერ წაიკითხოს.
 *
 * ჩავარდნაზე `null` და არა შეცდომა. ჩუმი უკან დახევა აქ სწორია და ეს
 * განსხვავდება ტოკენების წესისგან: ტოკენის არარსებობა ჩვენი შეცდომაა და
 * ხმამაღლა უნდა გატყდეს, Cloudinary-ის წამიერი ჩავარდნა კი ჩვენი არაა და
 * მისი ფასი 500 იქნებოდა, ანუ ბარათი საერთოდ არ გამოჩნდებოდა. ფოტოს
 * გარეშეც ბარათი ისევ ამბობს სახელს, ასაკს და ფასს.
 */
async function photoDataUri(publicId?: string): Promise<string | null> {
  if (!publicId || !CLOUD) return null;

  const url =
    `https://res.cloudinary.com/${CLOUD}/image/upload` +
    `/w_1000,h_1260,c_fill,q_auto,f_jpg/${publicId}`;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return `data:image/jpeg;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [product, color, fonts] = await Promise.all([
    getProductCardBySlug(slug),
    ogColors(),
    ogFonts(),
  ]);

  /* ნივთი აღარ არსებობს, ან მოდერაციაში დაბრუნდა. გვერდი ასეთ დროს 404-ია,
     ანუ აქამდე იშვიათად მოვდივართ, მაგრამ სურათმა შეცდომა არ უნდა დააგდოს:
     ეს გატეხილ ბარათს ნიშნავს იმ ბმულზე, რომელიც უკვე გაზიარებულია. */
  if (!product) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "#ffffff",
            fontFamily: "Noto Sans Georgian",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 46,
              fontWeight: 700,
              color: color("gray-900"),
            }}
          >
            ნივთი აღარ იყიდება
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 20,
              fontSize: 32,
              fontWeight: 700,
              color: color("secondary-700"),
            }}
          >
            all4kids.ge
          </div>
        </div>
      ),
      { ...size, fonts }
    );
  }

  const hasSale = product.salePrice != null;
  const age = ageRangeLabel(product.ageGroups);
  const photo = await photoDataUri(product.images[0]);

  /* ფოტოს გარეშე სვეტი ცარიელი არ რჩება: იმავე ილუსტრაციას ვდებთ, რაც
     საიტის საერთო ბარათზეა. თეთრი ლაქა ბარათის ნახევარზე გატეხილად
     იკითხება, ილუსტრაცია კი ბრენდად. */
  const fallback = photo
    ? null
    : `data:image/png;base64,${(
        await readFile(
          join(process.cwd(), "public", "illustrations", "kids", "kid-5.png")
        )
      ).toString("base64")}`;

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
        {/* --- მარცხენა სვეტი: ფოტო --- */}
        <div
          style={{
            display: "flex",
            width: PHOTO_COLUMN,
            height: "100%",
            alignItems: "center",
            justifyContent: "center",
            background: color("page"),
          }}
        >
          {photo ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={photo}
              alt=""
              width={PHOTO_COLUMN}
              height={size.height}
              style={{ objectFit: "cover" }}
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={fallback ?? ""}
              alt=""
              width={264}
              height={400}
              style={{ objectFit: "contain" }}
            />
          )}
        </div>

        {/* --- მარჯვენა სვეტი: ტექსტი --- */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            width: size.width - PHOTO_COLUMN,
            padding: "56px 64px",
          }}
        >
          {/* ეტიკეტების რიგი: საიდან არის და რომელი ასაკისთვის.
              ასაკი ბარათზე იმიტომ დგას, რომ სწორედ ის არის ამ კატალოგის
              მთავარი კითხვა, და ფასისგან განსხვავებით ის არ ბერდება. */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                display: "flex",
                background: color("gray-100"),
                color: color("gray-700"),
                borderRadius: 999,
                padding: "8px 20px",
                fontSize: 22,
                letterSpacing: 1,
              }}
            >
              all4kids.ge
            </div>
            {age && (
              <div
                style={{
                  display: "flex",
                  background: color("secondary-50"),
                  color: color("secondary-700"),
                  borderRadius: 999,
                  padding: "8px 20px",
                  fontSize: 22,
                }}
              >
                {age}
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 28,
              fontSize: 46,
              fontWeight: 700,
              lineHeight: 1.25,
              color: color("gray-900"),
            }}
          >
            {clamp(product.name, NAME_CAP)}
          </div>

          {/* ფასი ბარათის ყველაზე ძლიერი ელემენტია, ისევე როგორც კატალოგის
              ბარათზე. ფასდაკლებული `sale` ტონშია და ძველი ფასი გადახაზული
              გვერდით დგას: სწორედ ეს სხვაობა აჩერებს თვალს ლენტაში. */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 18,
              marginTop: 32,
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 72,
                fontWeight: 700,
                lineHeight: 1,
                color: hasSale ? color("sale-700") : color("gray-900"),
              }}
            >
              {gel(hasSale ? product.salePrice! : product.price)}
            </div>
            {hasSale && (
              <div
                style={{
                  display: "flex",
                  fontSize: 34,
                  color: color("gray-400"),
                  textDecoration: "line-through",
                  paddingBottom: 8,
                }}
              >
                {gel(product.price)}
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 36,
              fontSize: 26,
              color: color("gray-600"),
            }}
          >
            შემოწმებული ქართული მაღაზიები, ერთი კალათა, ერთი გადახდა
          </div>
        </div>
      </div>
    ),
    { ...size, fonts }
  );
}
