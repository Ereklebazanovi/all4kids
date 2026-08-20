import Link from "next/link";
import { MapPin, Repeat2, Gift } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import { Badge, Card } from "@/components/ui/Surface";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { CommunityPublic } from "@/lib/server/community";

/**
 * განცხადების ბარათი.
 *
 * ორი ტიპი ვიზუალურად უნდა განსხვავდებოდეს, თორემ დაფა ერთგვაროვან ნაკადად
 * იკითხება და მშობელი ვერ ხედავს, სად შეიძლება უბრალოდ წაღება და სად უნდა
 * სანაცვლო. ხატულა და ერთი წარწერა საკმარისია: ფერის მეორე სისტემა აქ
 * ზედმეტია, `berry` კი დეკორატიულია და სტატუსს ვერ ატარებს.
 */
export default function CommunityCard({ post }: { post: CommunityPublic }) {
  const isGiveaway = post.kind === "giveaway";
  const ages = ageRangeLabel(post.ageGroups);

  return (
    <Card
      as="li"
      className="group flex flex-col overflow-hidden transition-shadow hover:shadow-md"
    >
      <Link href={`/community/${post.id}`} className="flex flex-1 flex-col">
        {post.images[0] ? (
          <CloudImage
            src={post.images[0]}
            width={480}
            height={360}
            crop="fill"
            alt=""
            className="aspect-4/3 w-full object-cover"
          />
        ) : (
          /* ფოტოს გარეშე ბარათს მაინც სჭირდება ერთი ტონი, თორემ ბადეში ის
             ნახევრად ცარიელ ადგილად ჩანს. */
          <span className="flex aspect-4/3 w-full items-center justify-center bg-primary-50">
            {isGiveaway ? (
              <Gift size={28} className="text-primary-300" />
            ) : (
              <Repeat2 size={28} className="text-primary-300" />
            )}
          </span>
        )}

        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isGiveaway ? "success" : "info"}>
              {isGiveaway ? "ჩუქნის" : "ცვლის"}
            </Badge>
            {post.status === "taken" && <Badge tone="neutral">გატანილია</Badge>}
          </div>

          <h2 className="font-display text-base leading-snug font-semibold text-gray-900 transition-colors group-hover:text-primary-700">
            {post.title}
          </h2>

          {post.wants && (
            <p className="line-clamp-1 text-sm text-gray-600">
              სანაცვლოდ: {post.wants}
            </p>
          )}

          <p className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} />
              {post.city}
            </span>
            {ages && (
              <>
                <span aria-hidden>·</span>
                <span className="tnum">{ages}</span>
              </>
            )}
          </p>
        </div>
      </Link>
    </Card>
  );
}
