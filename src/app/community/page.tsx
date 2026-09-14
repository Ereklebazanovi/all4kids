import type { Metadata } from "next";
import { Plus } from "lucide-react";
import JsonLd from "@/components/JsonLd";
import Pagination from "@/components/catalog/Pagination";
import CommunityCard from "@/components/community/CommunityCard";
import CommunityFilters from "@/components/community/CommunityFilters";
import MyPostsLink from "@/components/community/MyPostsLink";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState, Notice } from "@/components/ui/Surface";
import { breadcrumbJsonLd } from "@/lib/jsonld";
import {
  getCommunityPage,
  getTakenCount,
  type CommunityFilters as Filters,
} from "@/lib/server/community";
import { isAgeGroup } from "@/lib/taxonomy";
import { COMMUNITY_DAYS, KINDS } from "@/lib/community-input";
import type { CommunityKind } from "@/types";

/* ==========================================================================
   Community დაფა (დანართი 2.2).

   რატომ არის ეს დაფა სწორედ ამ საიტზე და არა ზოგად განცხადებების პორტალზე:
   ბავშვის ნივთს ორი სიცოცხლე აქვს. ეტლი თვრამეტ თვეს მუშაობს და მერე
   დერეფანში დგას, კომბინიზონი ერთ სეზონს ძლებს. ის მშობელი, ვინც დღეს
   ახალ ეტლს ყიდულობს, თექვსმეტ თვეში იმავე საიტზე უნდა პოულობდეს ადგილს,
   სადაც მას გაათავისუფლებს. ეს არ არის მარკეტპლეისზე მიკრული ცალკე
   პროდუქტი, ეს იმავე ციკლის მეორე ნახევარია.

   
   ამიტომ დაფა კატალოგის ტაქსონომიას იყენებს და არა საკუთარს: იგივე
   ასაკობრივი ჯგუფები, იგივე ქალაქები. ორი სხვადასხვა ფილტრის სისტემა ერთ
   საიტზე იმას ნიშნავს, რომ არცერთს არ ენდობიან.
   ========================================================================== */

const PAGE_SIZE = 12;

/**
 * ISR. სია ყველასთვის ერთია, ანუ ბაზას თითო ვიზიტორზე არ ვეკითხებით.
 *
 * რიცხვი ხელით წერია და არა იმპორტით: Next-ი ამ ველს ბილდის დროს კითხულობს,
 * კოდის გაშვების გარეშე, ანუ იმპორტირებული მუდმივა მისთვის უცნობია და ბილდი
 * ჩავარდება („Invalid segment configuration export").
 */
export const revalidate = 300;

export const metadata: Metadata = {
  title: "გაჩუქება და ძებნა",
  description:
    "გააჩუქეთ ნივთები, რომლებიც აღარ გჭირდებათ, ან იპოვეთ საჭირო ნივთი სხვა მშობლებისგან. განცხადების დადება სრულიად უფასოა.",
};

interface Props {
  searchParams: Promise<{
    page?: string;
    kind?: string;
    city?: string;
    age?: string;
    q?: string;
  }>;
}

export default async function CommunityPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const filters: Filters = {
    ...(KINDS.some((item) => item.value === params.kind)
      ? { kind: params.kind as CommunityKind }
      : {}),
    ...(params.city ? { city: params.city } : {}),
    ...(params.age && isAgeGroup(params.age) ? { ageGroups: [params.age] } : {}),
    ...(params.q?.trim() ? { query: params.q } : {}),
  };

  const [{ posts, total, approximate }, taken] = await Promise.all([
    getCommunityPage(filters, page, PAGE_SIZE),
    getTakenCount(),
  ]);

  const pageCount = Math.ceil(total / PAGE_SIZE);
  const hasFilters = Object.keys(filters).length > 0;

  /* მისამართი გვერდებისთვის: მიმდინარე ფილტრები უნდა შენარჩუნდეს, თორემ
     მეორე გვერდზე გადასვლა ფილტრს აუქმებს. */
  const hrefFor = (next: number) => {
    const search = new URLSearchParams();
    if (filters.kind) search.set("kind", filters.kind);
    if (filters.city) search.set("city", filters.city);
    if (filters.ageGroups?.[0]) search.set("age", filters.ageGroups[0]);
    if (filters.query) search.set("q", filters.query);
    if (next > 1) search.set("page", String(next));
    const qs = search.toString();
    return qs ? `/community?${qs}` : "/community";
  };

  return (
    <Container size="wide" className="py-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "მთავარი", path: "/" },
          { name: "გაჩუქება და ძებნა", path: "/community" },
        ])}
      />

      {/* --- გვერდის თავი ---

          ადრე აქ ხუთსტრიქონიანი აბზაცი იდგა, რომელიც ტიპებს სიტყვებით
          ჩამოთვლიდა, მერე კი იმავეს ქვემოთ ფილტრიც იმეორებდა. ტელეფონზე ეს
          ნიშნავდა, რომ პირველი ეკრანი მთლიანად ტექსტი იყო.

          ახლა ახსნა ერთი სტრიქონია და დანარჩენს ორი ფერადი ფილა ამბობს,
          რომლებიც იქვე, ქვემოთ დგას: ხატულა უფრო სწრაფად კითხულობს
          „ჩუქნის, ეძებს"-ს, ვიდრე წინადადება.

          სათაური ვიწრო ეკრანზე ერთი საფეხურით პატარაა, იმავე მიზეზით, რის
          გამოც კატალოგშია: სერიფის სამსტრიქონიანი სათაური ტელეფონზე მარტო
          ბადეს ორმოცი პიქსელით ჩამოაგდებდა. */}

      <header className="mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <p className="label-caps text-gray-500">გაზიარების სივრცე</p>
          <h1 className="font-display text-2xl leading-tight font-bold text-gray-900 sm:text-3xl">
            გაჩუქება და ძებნა
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-gray-600">
            გააჩუქეთ ნივთები, რომლებიც აღარ გჭირდებათ, ან იპოვეთ საჭირო ნივთი სხვა მშობლებისგან. განცხადების დადება სრულიად უფასოა.
          </p>
        </div>

        {/* ორი მოქმედება ერთ რიგში: დადება და უკვე დადებულის მართვა.
            მეორე მხოლოდ ავტორიზებულს უჩანს და ის თავად წყვეტს, გამოჩნდეს
            თუ არა, რადგან ეს გვერდი ISR-ია. `flex-wrap` იმისთვის, რომ
            ვიწრო ეკრანზე ორი ღილაკი ერთმანეთს ქვემოთ ჩაუდგეს და ზოლი
            განივად არ გაიწელოს. */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ButtonLink href="/community/new" variant="primary">
            <Plus size={16} />
            განცხადების დადება
          </ButtonLink>
          <MyPostsLink />
        </div>
      </header>

      {/* სოციალური მტკიცებულება ერთი რიცხვით. ჩამრთველი „მაჩვენე
          გატანილებიც" იმავე მიზანს ემსახურებოდა, მაგრამ ვერ მიაღწევდა:
          ნაგულისხმევად გამორთული ფილტრი მხოლოდ იმას ხვდება, ვინც უკვე
          დარწმუნებულია, ხოლო ვისაც დარწმუნება სჭირდება, ის ფილტრამდე
          არასდროს მიდის. */}
      {taken > 0 && (
        <p className="tnum mb-6 text-sm text-mint-700">
          ბოლო {COMMUNITY_DAYS} დღეში {taken} ნივთმა ახალი პატრონი იპოვა.
        </p>
      )}

      <div className="mb-6">
        <CommunityFilters filters={filters} />
      </div>

      {posts.length === 0 ? (
        <EmptyState
          title={hasFilters ? "ამ ფილტრით არაფერი მოიძებნა" : "განცხადებები ჯერ არ არის"}
          description={
            hasFilters
              ? "სცადეთ სხვა ასაკი ან ქალაქი. ან თავად დადეთ განცხადება."
              : "პირველი განცხადება თქვენი იქნება. გააჩუქეთ ნივთები, რომლებიც აღარ გჭირდებათ, ან იპოვეთ საჭირო ნივთი სხვა მშობლებისგან. განცხადების დადება სრულიად უფასოა."
          }
          action={
            <ButtonLink href="/community/new" variant="primary">
              განცხადების დადება
            </ButtonLink>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {approximate && (
            <Notice tone="info">
              შედეგები ბევრია. დააზუსტეთ ქალაქი ან ასაკი, რომ ზუსტი სია ნახოთ.
            </Notice>
          )}

          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {posts.map((post) => (
              <CommunityCard key={post.id} post={post} />
            ))}
          </ul>

          <Pagination current={page} total={pageCount} hrefFor={hrefFor} />
        </div>
      )}
    </Container>
  );
}
