import Link from "next/link";
import type { ReactNode } from "react";
import { Card, Container, Notice } from "@/components/ui/Surface";
import { HAS_PLACEHOLDERS } from "@/content/legal/company";
import type { LegalBlock, LegalDoc } from "@/content/legal/types";

/* ==========================================================================
   სამართლებრივი დოკუმენტის ჩვენება.

   ერთი კომპონენტი ორივე დოკუმენტისთვის: წესები და კონფიდენციალურობა ერთი
   და იმავე თვალით უნდა იკითხებოდეს, თორემ მომხმარებელი ფიქრობს, რომ ერთი
   მათგანი უფრო „ნამდვილია".
   ========================================================================== */

/** `**მუქი**` და `[ბმული](/misamarti)` ტექსტში */
const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;

function inline(text: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={index} className="font-semibold text-gray-900">
            {part.slice(2, -2)}
          </strong>
        );
      }

      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (link) {
        return (
          <Link
            key={index}
            href={link[2]}
            className="font-medium text-secondary-700 underline underline-offset-2 hover:text-secondary-800"
          >
            {link[1]}
          </Link>
        );
      }

      return part;
    });
}

function Block({ block }: { block: LegalBlock }) {
  if (block.type === "p") {
    return (
      <p className="text-sm leading-relaxed text-gray-700">
        {inline(block.text)}
      </p>
    );
  }

  if (block.type === "list") {
    return (
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-gray-700 marker:text-gray-400">
        {block.items.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </ul>
    );
  }

  /* ცხრილი ვიწრო ეკრანზე თავად გორავს. გვერდის სხეული ჰორიზონტალურად
     არასდროს უნდა გაიწელოს: ერთი ცხრილი მთელ ტექსტს ატეხავს. */
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-lg border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200">
            {block.head.map((cell) => (
              <th
                key={cell}
                className="label-caps px-3 py-2 text-gray-500"
                scope="col"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => (
            <tr key={row[0]} className="border-b border-gray-100 last:border-0">
              <td className="px-3 py-2.5 text-gray-700">{row[0]}</td>
              <td className="px-3 py-2.5 text-gray-600">{row[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LegalDocument({ doc }: { doc: LegalDoc }) {
  const unfinished =
    HAS_PLACEHOLDERS ||
    doc.effectiveFrom.includes("{{") ||
    doc.updatedAt.includes("{{");

  return (
    <Container size="narrow" className="py-10 sm:py-14">
      <header className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold text-gray-900 sm:text-4xl">
          {doc.title}
        </h1>

        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
          <div className="flex gap-1.5">
            <dt className="text-gray-500">ვერსია:</dt>
            <dd className="tnum font-medium text-gray-800">{doc.version}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-gray-500">ძალაშია:</dt>
            <dd className="tnum font-medium text-gray-800">
              {doc.effectiveFrom}
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-gray-500">ბოლო განახლება:</dt>
            <dd className="tnum font-medium text-gray-800">{doc.updatedAt}</dd>
          </div>
        </dl>

        {doc.intro.map((text, index) => (
          <p key={index} className="text-sm leading-relaxed text-gray-700">
            {inline(text)}
          </p>
        ))}
      </header>

      {/* გაფრთხილება საჯაროდაც ჩანს, სანამ შესავსები ადგილი რჩება.

          ადრე ის მხოლოდ დეველოპმენტში იხატებოდა და ლოგიკაც გასაგები იყო:
          მომხმარებელს ეს შეტყობინება არაფერს ეუბნება. მაგრამ საიტი
          გამოქვეყნდა შევსებამდე და ვინც გვერდს გახსნის, `{{ ს/კ }}`-ს
          დაინახავს. ახსნის გარეშე ეს გატეხილ გვერდად იკითხება, ახსნით კი
          მომზადების პროცესად. ორივე შემთხვევაში ეს დროებითია და ტექსტის
          შევსებისთანავე თავისით ქრება.

          თარიღებიც ითვლება და არა მხოლოდ რეკვიზიტები. ისინი თვით დოკუმენტს
          ეკუთვნის და არა `COMPANY`-ს, ანუ ძველი პირობით რეკვიზიტების შევსება
          გაფრთხილებას ჩააქრობდა, ხოლო „ძალაშია: {{ თარიღი }}" გვერდზე
          დარჩებოდა: ახსნა გაქრებოდა, შეცდომა კი დარჩებოდა. */}
      {unfinished && (
        <div className="mt-6">
          <Notice tone="pending">
            დოკუმენტი მომზადების პროცესშია. ორმაგ ფრჩხილებში ჩასმული ადგილები
            შეივსება ძალაში შესვლამდე.
            {process.env.NODE_ENV !== "production" &&
              " შესავსებია src/content/legal/company.ts და დოკუმენტის თარიღები."}
          </Notice>
        </div>
      )}

      <Card className="mt-8 p-5">
        <p className="label-caps text-gray-500">შინაარსი</p>
        <ol className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {doc.articles.map((article) => (
            <li key={article.number} className="text-sm">
              <a
                href={`#muxli-${article.number}`}
                className="text-gray-600 transition-colors hover:text-primary-600"
              >
                <span className="tnum text-gray-400">{article.number}.</span>{" "}
                {article.title}
              </a>
            </li>
          ))}
        </ol>
      </Card>

      <div className="mt-10 flex flex-col gap-9">
        {doc.articles.map((article) => (
          <section
            key={article.number}
            id={`muxli-${article.number}`}
            className="scroll-mt-24"
          >
            <h2 className="text-lg font-semibold text-gray-900">
              მუხლი {article.number}. {article.title}
            </h2>
            <div className="mt-3 flex flex-col gap-3">
              {article.blocks.map((block, index) => (
                <Block key={index} block={block} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </Container>
  );
}
