import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Repeat2, Gift, Clock, Search } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import ContactReveal from "@/components/community/ContactReveal";
import { Badge, Card, Container, Notice } from "@/components/ui/Surface";
import { getCommunityPost } from "@/lib/server/community";
import { ageGroupLabel } from "@/lib/taxonomy";
import { isLooking, kindBadge } from "@/lib/community-input";
import { formatDate } from "@/lib/format";

/* ==========================================================================
   ერთი განცხადება.

   `noindex` განზრახ. განცხადება თხელი და ვადიანი ტექსტია, ხოლო ასეთი
   გვერდების მასა ზუსტად ის არის, რაც დომენს ასუსტებს: დღეს ის არსებობს,
   ოცდაათ დღეში კი აღარ. ბლოგი ინდექსაციას აშენებს და დაფამ ის არ უნდა
   შეჭამოს. სია ინდექსირებადია, ცალკეული განცხადება არა.

   „გატანილი" განცხადება გვერდზე რჩება და 404-ს არ აბრუნებს: გაზიარებული
   ბმული უნდა მუშაობდეს, ხოლო „უკვე წაიღეს" თავისთავად პასუხია იმაზე,
   რისთვისაც ადამიანი შემოვიდა.
   ========================================================================== */

export const revalidate = 300;

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await getCommunityPost(id);
  if (!post) return { title: "განცხადება ვერ მოიძებნა" };

  return {
    title: post.title,
    description: post.description.slice(0, 160),
    robots: { index: false, follow: true },
  };
}

export default async function CommunityPostPage({ params }: Props) {
  const { id } = await params;
  const post = await getCommunityPost(id);
  if (!post) notFound();

  const looking = isLooking(post.kind);

  return (
    <Container size="narrow" className="py-8">
      <Link
        href="/community"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-gray-600 transition-colors hover:text-primary-700"
      >
        <ArrowLeft size={16} />
        დაფაზე დაბრუნება
      </Link>

      {post.status === "taken" && (
        <div className="mb-6">
          <Notice tone="success">
            {looking
              ? "ავტორმა ნივთი უკვე იპოვა. დაფაზე სხვა განცხადებებია."
              : "ეს ნივთი უკვე გატანილია. დაფაზე სხვა განცხადებებია."}
          </Notice>
        </div>
      )}

      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                looking ? "pending" : post.kind === "giveaway" ? "success" : "info"
              }
            >
              {looking ? (
                <Search size={12} />
              ) : post.kind === "giveaway" ? (
                <Gift size={12} />
              ) : (
                <Repeat2 size={12} />
              )}
              {kindBadge(post.kind)}
            </Badge>
            {post.categoryName && <Badge tone="neutral">{post.categoryName}</Badge>}
          </div>

          <h1 className="font-display text-2xl leading-tight font-bold text-gray-900 sm:text-3xl">
            {post.title}
          </h1>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} />
              {post.city}
            </span>
            <span aria-hidden>·</span>
            <span className="tnum inline-flex items-center gap-1">
              <Clock size={14} />
              {formatDate(post.bumpedAt)}
            </span>
          </p>
        </header>

        {post.images.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {post.images.map((image, index) => (
              <CloudImage
                key={image}
                src={image}
                width={800}
                height={600}
                crop="fill"
                alt=""
                /* პირველი ფოტო სრულ სიგანეზე: ის მთავარია და ბადეში
                   დანარჩენებთან თანაბრად დგომა მას ამცირებს. */
                className={
                  index === 0
                    ? "aspect-4/3 w-full rounded-lg object-cover sm:col-span-2"
                    : "aspect-4/3 w-full rounded-lg object-cover"
                }
              />
            ))}
          </div>
        )}

        <Card className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-base font-semibold text-gray-900">
              {looking ? "რა სჭირდება" : "აღწერა"}
            </h2>
            {/* `whitespace-pre-line` და არა მარკირება: ეს ტექსტი
                მომხმარებელმა დაწერა და HTML-ად ვერასდროს იქცევა. React
                მას ისედაც ეკრანავს, აბზაცები კი უნდა შენარჩუნდეს. */}
            <p className="whitespace-pre-line text-sm leading-relaxed text-gray-700">
              {post.description}
            </p>
          </div>

          {post.wants && (
            <div className="flex flex-col gap-1 rounded-md bg-secondary-50 p-3">
              <p className="label-caps text-secondary-800">სანაცვლოდ ეძებს</p>
              <p className="text-sm text-gray-800">{post.wants}</p>
            </div>
          )}

          {post.ageGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-caps text-gray-500">ასაკი</span>
              {post.ageGroups.map((age) => (
                <Badge key={age} tone="neutral">
                  {ageGroupLabel(age)}
                </Badge>
              ))}
            </div>
          )}
        </Card>

        {post.status === "active" && (
          <Card className="flex flex-col gap-3 p-5">
            <h2 className="font-display text-base font-semibold text-gray-900">
              დაკავშირება
            </h2>
            {looking && (
              <p className="text-sm text-gray-600">
                თუ ეს ნივთი თქვენთან დგას, დაურეკეთ. სწორედ ასეთი თხოვნაა
                ყველაზე მარტივი გზა, რომ გამოუყენებელმა ნივთმა პატრონი იპოვოს.
              </p>
            )}
            <ContactReveal postId={post.id} authorName={post.authorName} />
          </Card>
        )}

        {/* პასუხისმგებლობა ღიად წერია. დაფაზე ნივთს მშობელი დებს და არა
            მაღაზია: აქ არც გადახდაა, არც მიტანა და არც გარანტია, ანუ ეს
            წინადადება მოსალოდნელს ასწორებს მანამ, სანამ ვინმე დარეკავს. */}
        <p className="text-xs leading-relaxed text-gray-500">
          განცხადებას მომხმარებელი დებს. all4kids ნივთს არ ამოწმებს, გადახდაში
          არ მონაწილეობს და მიტანას არ უზრუნველყოფს. შეთანხმება მხარეებს
          შორისაა.
        </p>
      </div>
    </Container>
  );
}
