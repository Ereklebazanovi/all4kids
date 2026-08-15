import type { JsonLdNode } from "@/lib/jsonld";

/**
 * schema.org-ის ბლოკი გვერდზე.
 *
 * `<script type="application/ld+json">` და არა `<meta>`: ეს ტექსტი ბრაუზერს
 * არ ეხება, მას მხოლოდ საძიებო სისტემა კითხულობს, ამიტომ არც სტილი აქვს და
 * არც ხილვადობა.
 *
 * `<` ეკრანირდება და ეს არ არის სიფრთხილე მარაგისთვის: პროდუქტის სახელს
 * ვენდორი წერს, და თუ ვინმემ იქ `</script>` ჩაწერა, ბრაუზერი თეგს სწორედ იმ
 * ადგილას დახურავს და დანარჩენი JSON გვერდის შიგთავსად აღიქმება.
 * `dangerouslySetInnerHTML` აქ აუცილებელია, რადგან React-ის ჩვეულებრივი
 * ჩასმა ბრჭყალებს ისე ეკრანირებს, რომ JSON აღარ იკითხება.
 */
export default function JsonLd({ data }: { data: JsonLdNode | JsonLdNode[] }) {
  const nodes = Array.isArray(data) ? data : [data];
  return (
    <>
      {nodes.map((node, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(node).replace(/</g, "\\u003c"),
          }}
        />
      ))}
    </>
  );
}
