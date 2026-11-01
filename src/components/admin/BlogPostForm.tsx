"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CldImage } from "next-cloudinary";
import { ExternalLink, Eye, EyeOff, ImagePlus, Save, X } from "lucide-react";
import RichTextEditor from "@/components/admin/RichTextEditor";
import UploadWidget from "@/components/UploadWidget";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Badge, Card, Notice, SectionHeading } from "@/components/ui/Surface";
import {
  AUTHOR_MAX,
  CONTENT_MIN_CHARS,
  EXCERPT_MAX,
  META_DESCRIPTION_MAX,
  META_TITLE_MAX,
  TITLE_MAX,
  validateBlogPost,
  type BlogPostInput,
} from "@/lib/blog-input";
import { createBlogPost, updateBlogPost } from "@/services/blog";
import type { BlogPost } from "@/types";

/* ==========================================================================
   სტატიის ფორმა, ერთი ორივესთვის: ახლისთვისაც და რედაქტირებისთვისაც.

   ორი თითქმის ერთნაირი ფორმა ორ ფაილში ის კლასიკური ადგილია, სადაც ერთ დღეს
   ერთს ველი დაემატება და მეორეს არა.

   ორი ღილაკი და არა ჩამრთველი „გამოქვეყნებულია". მიზეზი ისაა, რომ ეს ორი
   სხვადასხვა განზრახვაა და არა ერთი ველის ორი მნიშვნელობა: „შენახვა" ნიშნავს
   „ჯერ არ დამთავრებულა, არავინ დაინახოს", „გამოქვეყნება" კი „მზადაა". ჩამრთველი
   ორივეს ერთ ღილაკში ატევდა და ადმინს აიძულებდა, შენახვამდე გაიხსენოს, რომელ
   მდგომარეობაშია ის.
   ========================================================================== */

interface Props {
  /** არსებული სტატია, ან `null` ახლისთვის */
  post: BlogPost | null;
}

export default function BlogPostForm({ post }: Props) {
  const router = useRouter();

  const [title, setTitle] = useState(post?.title ?? "");
  const [contentHtml, setContentHtml] = useState(post?.contentHtml ?? "");
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [authorName, setAuthorName] = useState(post?.authorName ?? "");
  const [coverImage, setCoverImage] = useState(post?.coverImage ?? "");
  const [metaTitle, setMetaTitle] = useState(post?.metaTitle ?? "");
  const [metaDescription, setMetaDescription] = useState(
    post?.metaDescription ?? ""
  );

  /* ტექსტის სიგრძე მარკირების გარეშე. რედაქტორი აწვდის, რადგან `<p></p>`
     ორი სიმბოლოა HTML-ში და ნული ეკრანზე. */
  const [textLength, setTextLength] = useState(0);

  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);

  function collect(published: boolean): BlogPostInput {
    return {
      title,
      contentHtml,
      excerpt,
      /* ცარიელიც იგზავნება და არა `undefined`: სერვერს უნდა შეეძლოს
         არსებული ხელმოწერის წაშლა, გამოტოვება კი ძველს დატოვებდა. */
      authorName,
      published,
      coverImage: coverImage || undefined,
      metaTitle: metaTitle || undefined,
      metaDescription: metaDescription || undefined,
    };
  }

  async function submit(published: boolean) {
    setError("");
    const input = collect(published);

    /* იმავე ფუნქციით, რითაც სერვერი: ერთი წესი ორივე მხარეს. აქ ის მხოლოდ
       იმისთვისაა, რომ ადმინმა პასუხი ქსელის გარეშე მიიღოს. */
    const problem = validateBlogPost(input, textLength);
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(published ? "publish" : "draft");
    try {
      if (post) {
        await updateBlogPost(post.id, input);
      } else {
        const created = await createBlogPost(input);

        /* ჩანახატი რედაქტირების გვერდზე რჩება: ადმინი წერას აგრძელებს და
           სიაში გადაგდება მას თავიდან გახსნას აიძულებდა.

           გამოქვეყნება კი სიაში გადადის, დანარჩენი შენახვების მსგავსად. ადრე
           ორივე შემთხვევა რედაქტირებაზე რჩებოდა და შედეგი დამაბნეველი იყო:
           ადამიანი „გამოქვეყნებას" აჭერდა და იმავე გვერდზე რჩებოდა, ღილაკზე
           კი უკვე „ცვლილების გამოქვეყნება" ეწერა, თითქოს რაღაც ცვლილებაზე
           ელაპარაკებოდნენ, რომელიც მას არ გაუკეთებია. სიაში სტატია მწვანე
           ნიშნით დგას და გვერდით საიტზე გადასვლის ბმულია, ანუ პასუხი
           „გამოქვეყნდა?" კითხვაზე იქ თვალსაჩინოა. */
        if (!published) {
          router.replace(`/admin/blog/${created.id}`);
          router.refresh();
          return;
        }
      }
      router.push("/admin/blog");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "სტატია ვერ შეინახა.");
    } finally {
      setSaving(null);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    /* Enter ველში ყოველთვის შენახვას ნიშნავს და არა გამოქვეყნებას: შემთხვევით
       გამოქვეყნებული ნახევრად დაწერილი სტატია ისეთი შეცდომაა, რომელსაც
       Google-ს დანახვაც შეიძლება მოასწროს. */
    submit(false);
  }

  const publishedAlready = post?.published === true;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      {error && <Notice>{error}</Notice>}

      <div className="flex flex-col gap-4">
        <Field label="სათაური" required hint={`${title.length}/${TITLE_MAX}`}>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={TITLE_MAX}
            placeholder="მაგალითად, როგორ ავურჩიოთ ველოსიპედი ხუთი წლის ბავშვს"
          />
        </Field>

        {/* ხელმოწერა და არა ანგარიშის სახელი. არჩევითია განზრახ: სტატიას
            შეიძლება ხელს არავინ აწერდეს, და ცარიელი ველი სწორედ ამას
            ნიშნავს. */}
        <Field
          label="ავტორი"
          hint={
            authorName
              ? `${authorName.length}/${AUTHOR_MAX}`
              : "არჩევითი. ცარიელი დატოვეთ და სტატიაზე ავტორი საერთოდ არ გამოჩნდება."
          }
        >
          <Input
            value={authorName}
            onChange={(event) => setAuthorName(event.target.value)}
            maxLength={AUTHOR_MAX}
            placeholder="სახელი, ან მაგალითად all4kids-ის რედაქცია"
          />
        </Field>

        {/* მისამართი მხოლოდ მაშინ ჩანს, როცა ის უკვე არსებობს და დაბლოკილია:
            გამოქვეყნებულის მისამართს ვერ ვცვლით, რადგან გარე ბმულები და
            Google-ის ინდექსი მასზე დგას. */}
        {post && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-gray-500">მისამართი:</span>
            <code className="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-700">
              /blog/{post.slug}
            </code>
            {publishedAlready ? (
              <>
                <Badge tone="success">გამოქვეყნებული</Badge>
                <a
                  href={`/blog/${post.slug}`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-1 text-secondary-700 hover:text-secondary-800"
                >
                  <ExternalLink size={14} />
                  ნახვა საიტზე
                </a>
              </>
            ) : (
              <span className="text-xs text-gray-500">
                სათაურთან ერთად შეიცვლება, სანამ სტატია გამოქვეყნებული არ არის
              </span>
            )}

            {/* წინასწარი ნახვა ორივე მდგომარეობაზე: ჩანახატს საჯარო
                მისამართი არ აქვს, გამოქვეყნებულს კი შენახვამდე ნახვა
                სჭირდება. ბმულია და არა ღილაკი, რომ ახალ ჩანართში გაიხსნას
                და ფორმა ხელუხლებელი დარჩეს. */}
            <a
              href={`/admin/blog/${post.id}/preview`}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-1 text-secondary-700 hover:text-secondary-800"
            >
              <Eye size={14} />
              წინასწარი ნახვა
            </a>
          </div>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <SectionHeading title="ტექსტი" />
        <RichTextEditor
          value={contentHtml}
          onChange={setContentHtml}
          onTextLengthChange={setTextLength}
        />
        {/* რიცხვი ღიად წერია, რომ გამოქვეყნებაზე უარი მოულოდნელი არ იყოს */}
        <p className="tnum text-xs text-gray-500">
          {textLength} სიმბოლო
          {textLength < CONTENT_MIN_CHARS &&
            `, გამოსაქვეყნებლად საჭიროა ${CONTENT_MIN_CHARS}`}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading title="ბარათი და გაზიარება" />
        <Card className="flex flex-col gap-5 p-5">
          <Field
            label="ანოტაცია"
            hint={
              excerpt
                ? `${excerpt.length}/${EXCERPT_MAX}`
                : "ცარიელი დატოვეთ და ტექსტის დასაწყისიდან თავად აეწყობა"
            }
          >
            <Textarea
              value={excerpt}
              onChange={(event) => setExcerpt(event.target.value)}
              maxLength={EXCERPT_MAX}
              rows={2}
              placeholder="ერთი-ორი წინადადება, რომელიც სიაში და გაზიარებისას ჩანს"
            />
          </Field>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-800">
              მთავარი ფოტო
            </span>
            <div className="flex flex-wrap items-start gap-3">
              {coverImage && (
                <div className="relative">
                  <CldImage
                    src={coverImage}
                    width={320}
                    height={180}
                    crop="fill"
                    alt=""
                    className="h-24 w-42 rounded-md border border-gray-200 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setCoverImage("")}
                    className="absolute -top-2 -right-2 rounded-full bg-gray-900 p-1 text-white transition-colors hover:bg-primary-600"
                    aria-label="ფოტოს წაშლა"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              {/* ვიჯეტი ყოველთვის მიმაგრებულია და ტერნარის მეორე მხარეს
                  აღარაა: ატვირთვის შემდეგ მისი მოხსნა სწორედ ის იყო, რაც
                  გვერდზე უხილავ ფენას ტოვებდა და სქროლს კლავდა. ახლა მხოლოდ
                  ღილაკი ქრება. */}
              <UploadWidget onUploaded={(asset) => setCoverImage(asset.publicId)}>
                {(open) =>
                  coverImage ? null : (
                    <button
                      type="button"
                      onClick={open}
                      className="flex h-24 w-42 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-gray-300 text-xs text-gray-500 transition-colors hover:border-primary-400 hover:bg-primary-50 hover:text-primary-600"
                    >
                      <ImagePlus size={20} />
                      ატვირთვა
                    </button>
                  )
                }
              </UploadWidget>
              <p className="max-w-xs text-xs text-gray-500">
                სიაშიც ჩანს და Facebook-ზე გაზიარებისასაც. ჰორიზონტალური ფოტო
                უკეთესია: ბარათი განივია.
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* SEO ცალკე ბლოკში და ბოლოში: ის არჩევითია და ორივე ველს ნაგულისხმევი
          აქვს, ანუ ადმინს მასთან შეხება არ სჭირდება. */}
      <section className="flex flex-col gap-3">
        <SectionHeading title="SEO, არჩევითი" />
        <Card className="flex flex-col gap-5 p-5">
          <Field
            label="სათაური Google-ისთვის"
            hint={
              metaTitle
                ? `${metaTitle.length}/${META_TITLE_MAX}`
                : "ცარიელია: გამოიყენება სტატიის სათაური"
            }
          >
            <Input
              value={metaTitle}
              onChange={(event) => setMetaTitle(event.target.value)}
              maxLength={META_TITLE_MAX}
            />
          </Field>
          <Field
            label="აღწერა Google-ისთვის"
            hint={
              metaDescription
                ? `${metaDescription.length}/${META_DESCRIPTION_MAX}`
                : "ცარიელია: გამოიყენება ანოტაცია"
            }
          >
            <Textarea
              value={metaDescription}
              onChange={(event) => setMetaDescription(event.target.value)}
              maxLength={META_DESCRIPTION_MAX}
              rows={2}
            />
          </Field>
        </Card>
      </section>

      {/* ღილაკები ქვედა კიდეზე ეკერება: სტატია გრძელია და შენახვა ყოველთვის
          ხელთ უნდა იყოს, თორემ ადმინი ყოველ ჯერზე ბოლომდე ჩამოდის. */}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <Button
          type="submit"
          variant="outline"
          disabled={saving !== null}
        >
          <Save size={16} />
          {saving === "draft" ? "ინახება" : "შენახვა მონახაზად"}
        </Button>

        {publishedAlready ? (
          <Button
            type="button"
            onClick={() => submit(true)}
            disabled={saving !== null}
          >
            <Eye size={16} />
            {saving === "publish" ? "ინახება" : "ცვლილების გამოქვეყნება"}
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => submit(true)}
            disabled={saving !== null}
          >
            <Eye size={16} />
            {saving === "publish" ? "ქვეყნდება" : "გამოქვეყნება"}
          </Button>
        )}

        {publishedAlready && (
          <span className="flex items-center gap-1.5 text-xs text-gray-500">
            <EyeOff size={14} />
            დამალვა სტატიების სიიდან შეგიძლიათ
          </span>
        )}

        <ButtonLink href="/admin/blog" variant="ghost" className="ml-auto">
          გაუქმება
        </ButtonLink>
      </div>
    </form>
  );
}
