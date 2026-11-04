"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import KidArt from "@/components/KidArt";
import ImageUploader from "@/components/ImageUploader";
import { checkTaxId } from "@/lib/identifiers";
import { PHONE_ERROR, formatPhone, isValidPhone, phoneDigits } from "@/lib/phone";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Field";
import PhoneInput from "@/components/ui/PhoneInput";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import type { LegalType, Vendor, VendorStatus } from "@/types";

const statusMessages: Record<VendorStatus, { title: string; text: string }> = {
  pending: {
    title: "განაცხადი მიღებულია",
    text: "განაცხადი წარმატებით გაიგზავნა განსახილველად.",
  },
  approved: {
    title: "თქვენ უკვე პარტნიორი ხართ",
    text: "გადადით ვენდორის პანელში პროდუქტების ასატვირთად და შეკვეთების სამართავად.",
  },
  rejected: {
    title: "განაცხადი უარყოფილია",
    text: "დამატებითი ინფორმაციისთვის დაგვიკავშირდით.",
  },
  suspended: {
    title: "ანგარიში შეჩერებულია",
    text: "დამატებითი ინფორმაციისთვის დაგვიკავშირდით.",
  },
};

export default function BecomePartnerPage() {
  /* `isSignedIn` და არა `firebaseUser`.

     სტუმარსაც აქვს `firebaseUser`: `startGuestSession` checkout-ზე ირთვება,
     ანუ ვინც სტუმრად იყიდა, ამ გვერდზე „შესულად" ითვლებოდა და სრულ ფორმას
     ხედავდა. ნამდვილი ბარიერი სერვერზეა (`/api/vendor/apply`), ეს კი იმას
     აკეთებს, რომ ადამიანმა ოცი ველი ტყუილად არ შეავსოს და უარი ბოლოს არ
     მიიღოს. იგივე შემოწმება `/community/new`-ს უკვე აქვს. */
  const { firebaseUser, profile, isSignedIn, loading } = useAuth();

  /* ვენდორის დოკუმენტის პასუხი, იმ uid-თან ერთად, რომელსაც ის ეკუთვნის.
     სტატუსი და ნომერი ერთად ჩაიწერება და არა ცალ-ცალკე: ორივე ერთი
     წაკითხვიდან მოდის, ანუ ცალკე მდგომარეობებად დაშლა მათ ერთმანეთისგან
     დამოუკიდებლად ცვლის საშუალებას მხოლოდ ხარვეზისთვის იძლეოდა.

     ნომერი ცალკე ინახება და არა `phone` ველში: ეს ეკრანი მაშინაც ჩანს, როცა
     ადამიანი განაცხადის გაგზავნიდან დღეების შემდეგ ბრუნდება, ფორმა კი
     მაშინ საერთოდ არ შევსებულა. ანუ წყარო ვენდორის დოკუმენტია და
     გაგზავნის წამს ეს-ესაა ჩაწერილი ნომერი. */
  const [answer, setAnswer] = useState<{
    uid: string;
    status: VendorStatus | null;
    phone: string;
  } | null>(null);

  const [businessName, setBusinessName] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [viber, setViber] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // იურიდიული იდენტობა: პლატფორმაზე ფული მოძრაობს და ვისთანაც გვაქვს
  // საქმე, უნდა ვიცოდეთ. ინსტაგრამის გვერდიც ფიზიკურ პირად ფიქსირდება.
  const [legalType, setLegalType] = useState<LegalType>("individual");
  const [legalName, setLegalName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [website, setWebsite] = useState("");
  const [address, setAddress] = useState("");
  const [logo, setLogo] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);

  /* სტუმარსაც `firebaseUser` აქვს, მაგრამ მაღაზია მას ვერ ექნება: ქვემოთ
     ისედაც ანგარიშის შექმნის ეკრანს დაინახავს, ანუ ეს წაკითხვა უშედეგოდ
     გადაიხდებოდა. `uid` სწორედ ამიტომ ითვლის `isSignedIn`-საც. */
  const uid = isSignedIn ? (firebaseUser?.uid ?? null) : null;

  useEffect(() => {
    if (loading || uid === null) return;
    let alive = true;
    getDoc(doc(db, COLLECTIONS.vendors, uid))
      .then((snap) => {
        if (!alive) return;
        const found = snap.exists() ? (snap.data() as Vendor) : null;
        setAnswer({
          uid,
          status: found?.status ?? null,
          phone: found?.contacts?.phone ?? "",
        });
      })
      .catch(() => {
        /* წაკითხვის უარი ისეთივე პასუხია, როგორც ცარიელი დოკუმენტი: ფორმა
           უნდა გაიხსნას და არა სამუდამოდ დარჩეს ჩატვირთვაზე. */
        if (alive) setAnswer({ uid, status: null, phone: "" });
      });
    return () => {
      alive = false;
    };
  }, [loading, uid]);

  /* ლოდინი რენდერისას ითვლება და არა ეფექტში: სწორედ ეფექტიდან გამოძახებული
     `setChecking(false)` იწვევდა ზედმეტ რენდერს. ვისაც ანგარიში არ აქვს,
     მისთვის საკითხავიც არაფერია, ანუ ლოდინიც არ არსებობს. */
  const resolved = answer && answer.uid === uid ? answer : null;
  const checking = uid !== null && resolved === null;
  const existingStatus = resolved?.status ?? null;
  const savedPhone = resolved?.phone ?? "";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!firebaseUser) return;
    setError("");

    if (!agreed) {
      setError("განაცხადის გასაგზავნად დაეთანხმეთ თანამშრომლობის წესებს");
      return;
    }

    // ნომერი გაგზავნამდე მოწმდება: შეცდომილი კოდი მერე ხელშეკრულებაში ხვდება
    const checked = checkTaxId(taxId, legalType);
    if ("error" in checked) {
      setError(checked.error);
      return;
    }

    /* საკონტაქტო ნომერი მაღაზიის საჯარო ნომერია: ის პროდუქტის გვერდზე
       დგას და მყიდველი სწორედ მას რეკავს. */
    if (!isValidPhone(phone)) {
      setError(PHONE_ERROR);
      return;
    }

    /* იურიდიული პირისთვის მისამართი სავალდებულოა: ის პროდუქტის გვერდზე
       ქვეყნდება და კანონიც მოვაჭრის მისამართს ითხოვს. ფიზიკურ პირს ეს
       ველი არჩევითი რჩება, რადგან იქ ის ხშირად საცხოვრებელია. */
    if (legalType === "company" && !address.trim()) {
      setError("იურიდიული პირისთვის მისამართი სავალდებულოა");
      return;
    }

    setSubmitting(true);

    /* დოკუმენტს სერვერი ქმნის და არა ეს ფორმა. მიზეზი თანხმობაა: ვენდორთან
       ქაღალდი არსად იწერება, ანუ `acceptedTerms` ხელშეკრულების ერთადერთი
       მტკიცებულებაა, და ბრაუზერიდან ნაწერი ვერსია მტკიცებულება ვერ იქნება.
       ვერსიას აქედან საერთოდ არ ვგზავნით: მას სერვერი აწერს. */
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch("/api/vendor/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          businessName,
          phone,
          description,
          whatsapp,
          viber,
          instagram,
          facebook,
          website,
          address,
          logoUrl: logo[0] ?? "",
          legalType,
          legalName,
          taxId: checked.value,
          termsAccepted: agreed,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "განაცხადის გაგზავნა ვერ მოხერხდა. სცადეთ ხელახლა.");
        return;
      }
      /* პასუხს ადგილზევე ვწერთ და დოკუმენტს თავიდან აღარ ვკითხულობთ:
         სტატუსი და ნომერი ორივე ახლა გაიგზავნა, ანუ უკვე ვიცით. */
      if (uid) setAnswer({ uid, status: "pending", phone: phoneDigits(phone) });
      /* ზემოთ აქაჩვა ხელით.

         `ScrollToTop` ამას ვერ დაიჭერს და ეს მისი ნაკლი არ არის: მარშრუტი
         არ შეცვლილა, იმავე გვერდმა უბრალოდ სხვა შიგთავსი დახატა. ამის
         გარეშე ადამიანი გრძელი ფორმის ბოლოში რჩებოდა, „განაცხადი
         მიღებულია" კი ეკრანის ზემოთ იყო და ის ვერ ხედავდა: ერთი შეხედვით
         დაჭერა უშედეგო გამოდიოდა.

         `instant` და არა ნაგულისხმევი: `globals.css` გლობალურად
         `scroll-behavior: smooth`-ს აყენებს, ანუ ნაგულისხმევი ქცევა
         გრძელი ფორმის სიმაღლეზე წამზე მეტ ანიმაციას ნიშნავდა. */
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("განაცხადის გაგზავნა ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || checking) {
    return (
      <Container size="form" className="py-16">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (!isSignedIn) {
    return (
      <Container size="form" className="py-16">
        {/* `next` აუცილებელია: ამის გარეშე რეგისტრაციის შემდეგ ადამიანი
            მთავარ გვერდზე ვარდებოდა და პარტნიორობა იქვე წყდებოდა. ორივე
            ბმული მას ატარებს, რადგან ნაწილს ანგარიში აქვს და ნაწილს არა. */}
        <EmptyState
          title="გახდით პარტნიორი"
          description="განაცხადი ორ ნაბიჯად ივსება: ჯერ ანგარიში, შემდეგ მაღაზიის მონაცემები. ანგარიშის შექმნისთანავე აქვე დაბრუნდებით."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/register?next=/become-partner">
                ანგარიშის შექმნა
              </ButtonLink>
              <ButtonLink
                href="/login?next=/become-partner"
                variant="outline"
              >
                შესვლა
              </ButtonLink>
            </div>
          }
        />
      </Container>
    );
  }

  /* გაგზავნის შემდეგ ეს სრულფასოვანი დადასტურების ეკრანია და არა ცარიელი
     ჩარჩო შუა გვერდზე. ადრე „მოლოდინში" მდგომარეობას არც ილუსტრაცია
     ჰქონდა და არც ღილაკი, ანუ ადამიანი, რომელმაც ახლახან შეავსო გრძელი
     ფორმა, დიდ თეთრ გვერდზე ერთ პატარა ყუთს ხედავდა და აღარ იცოდა, რა
     ექნა. ვადას განზრახ არ ვწერთ: დაპირება, რომელსაც ვერ შევასრულებთ,
     უარესია, ვიდრე მისი არარსებობა. */
  if (existingStatus) {
    const message = statusMessages[existingStatus];
    return (
      <Container size="form" className="py-16">
        <Card className="flex flex-col items-start gap-5 p-7">
          {existingStatus === "pending" && (
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint-50 text-mint-700">
              <Check size={22} />
            </span>
          )}
          {existingStatus === "approved" && (
            <KidArt kid={2} className="max-w-28" />
          )}

          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-2xl font-bold text-gray-900">
              {message.title}
            </h1>
            <p className="text-sm leading-relaxed text-gray-600">
              {message.text}
            </p>
          </div>

          {/* შეყვანილი მონაცემების შეჯამება.

              ორივე ველი აქ იმიტომ ბრუნდება, რომ შეცდომით აკრეფილი ციფრი
              ან სიმბოლო მხოლოდ მათ შეუძლია შეამჩნიოს: სწორი მნიშვნელობა
              მხოლოდ მათ იციან და სწორედ ამ წამს უყურებენ ეკრანს.

              ელფოსტა განაცხადის ველი არ არის, ის ანგარიშიდან მოდის, ანუ
              აქ პირველად ჩანს ამ კონტექსტში: სწორედ მასზე მივა პასუხი.
              ნომერი კი მაღაზიის საჯარო ნომერია და პროდუქტის გვერდზე
              დგება დასარეკი ბმულით. */}
          {existingStatus === "pending" && (
            <dl className="flex w-full flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <dt className="text-sm text-gray-500">ელფოსტა</dt>
                <dd className="min-w-0 break-all text-sm font-medium text-gray-900">
                  {profile?.email || firebaseUser?.email || "არ არის მითითებული"}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <dt className="text-sm text-gray-500">საკონტაქტო ტელეფონი</dt>
                <dd className="tnum text-sm font-medium text-gray-900">
                  {savedPhone ? formatPhone(savedPhone) : "არ არის მითითებული"}
                </dd>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                მონაცემების შეცვლა შესაძლებელია პროფილის პარამეტრებიდან.
              </p>
            </dl>
          )}

          {existingStatus === "pending" && (
            <div className="w-full rounded-lg border border-gray-200 bg-gray-50 p-4">
              <p className="label-caps mb-2 text-gray-500">რა მოხდება შემდეგ</p>
              <ol className="flex list-decimal flex-col gap-1.5 pl-4 text-sm leading-relaxed text-gray-700">
                <li>ადმინისტრატორი გადაამოწმებს თქვენს მონაცემებს.</li>
                <li>დადასტურებისთანავე შეტყობინებას მიიღებთ და პანელი გაიხსნება.</li>
                <li>
                  პანელში ჯერ მიტანის პირობებსა და საბანკო ანგარიშს შეავსებთ,
                  შემდეგ კი პროდუქტებს ატვირთავთ.
                </li>
              </ol>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {existingStatus === "approved" ? (
              <ButtonLink href="/vendor">ვენდორის პანელი</ButtonLink>
            ) : (
              <ButtonLink href="/products" variant="outline">
                კატალოგის დათვალიერება
              </ButtonLink>
            )}
          </div>
        </Card>
      </Container>
    );
  }

  return (
    <Container size="form" className="py-16">
      <Card className="flex flex-col gap-6 p-7">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold text-gray-900">
            გახდით პარტნიორი
          </h1>
          <p className="text-sm leading-relaxed text-gray-600">
            შეავსეთ ფორმა და ადმინისტრატორის დადასტურების შემდეგ გაგეხსნებათ
            ვენდორის პანელი, სადაც პროდუქტებს ატვირთავთ და შეკვეთებს მართავთ.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field label="ბიზნესის სახელი" required>
            <Input
              type="text"
              required
              minLength={2}
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
            />
          </Field>

          <Field
            label="საკონტაქტო ტელეფონი"
            required
            hint="ეს ნომერი პროდუქტის გვერდზე გამოჩნდება"
            error={
              phone.length > 0 && !isValidPhone(phone) ? PHONE_ERROR : undefined
            }
          >
            <PhoneInput value={phone} onChange={setPhone} required />
          </Field>

          <Field
            label="აღწერა"
            hint="რას ყიდით ან რა სერვისს სთავაზობთ მომხმარებელს"
          >
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>

          {/* --- იურიდიული იდენტობა ---
              ცალკე ბლოკია და არა კონტაქტებში არეული: ეს სხვა ტიპის
              ინფორმაციაა და მისი დანიშნულება ვენდორს უნდა ესმოდეს. */}
          <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                იურიდიული მონაცემები
              </p>
              {/* ადრე აქ ეწერა, რომ ეს მონაცემები არსად ქვეყნდება. კანონი
                  ითხოვს, რომ მყიდველმა ყიდვამდე იცოდეს, ვისგან ყიდულობს,
                  ამიტომ ნაწილი მაინც ქვეყნდება და ვენდორმა ეს წინასწარ უნდა
                  იცოდეს. პირადი ნომერი კი მართლა არსად ჩანს. */}
              <p className="mt-1 text-xs leading-relaxed text-gray-600">
                ხელშეკრულებისა და ანგარიშსწორებისთვის ეს მონაცემები
                აუცილებელია. პროდუქტის
                გვერდზე გამოჩნდება თქვენი სრული დასახელება და მისამართი,
                ხოლო საიდენტიფიკაციო კოდი მხოლოდ იურიდიული პირის შემთხვევაში.
                ფიზიკური პირის პირადი ნომერი საჯაროდ არასდროს ქვეყნდება.
              </p>
            </div>

            <Field label="ვინ ხართ" required>
              <Select
                value={legalType}
                onChange={(event) =>
                  setLegalType(event.target.value as LegalType)
                }
              >
                <option value="individual">ფიზიკური პირი</option>
                <option value="company">იურიდიული პირი</option>
              </Select>
            </Field>

            <Field
              label={
                legalType === "individual"
                  ? "სახელი და გვარი"
                  : "იურიდიული დასახელება"
              }
              required
              hint={
                legalType === "individual"
                  ? "ისე, როგორც პირადობის მოწმობაშია"
                  : "ისე, როგორც რეესტრის ამონაწერშია"
              }
            >
              <Input
                type="text"
                required
                minLength={2}
                value={legalName}
                onChange={(event) => setLegalName(event.target.value)}
              />
            </Field>

            <Field
              label={
                legalType === "individual"
                  ? "პირადი ნომერი"
                  : "საიდენტიფიკაციო კოდი"
              }
              required
              hint={
                legalType === "individual" ? "11 ციფრი" : "9 ციფრი"
              }
            >
              <Input
                type="text"
                inputMode="numeric"
                required
                value={taxId}
                onChange={(event) => setTaxId(event.target.value)}
              />
            </Field>
          </div>

          {/* ყველა ველს მაგალითი აქვს. მინიშნების გარეშე ვენდორი ვერ
              ხვდებოდა, ნომერი ჩაეწერა თუ ბმული, და ველს ცარიელს ტოვებდა.

              ეს ოთხივე სერვისის გვერდზე სწრაფ ღილაკად იხატება, ანუ ცარიელი
              ველი პირდაპირ დაკარგული ლიდია. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="WhatsApp"
              hint="ნომერი, რომელზეც WhatsApp გაქვთ"
              error={
                whatsapp.length > 0 && !isValidPhone(whatsapp)
                  ? PHONE_ERROR
                  : undefined
              }
            >
              <PhoneInput value={whatsapp} onChange={setWhatsapp} />
            </Field>
            <Field
              label="Viber"
              hint="ნომერი, რომელზეც Viber გაქვთ"
              error={
                viber.length > 0 && !isValidPhone(viber) ? PHONE_ERROR : undefined
              }
            >
              <PhoneInput value={viber} onChange={setViber} />
            </Field>
            <Field label="Instagram" hint="მაგალითად @all4kids">
              <Input
                type="text"
                placeholder="@all4kids"
                value={instagram}
                onChange={(event) => setInstagram(event.target.value)}
              />
            </Field>
          </div>

          <Field label="Facebook გვერდი" hint="მაგალითად facebook.com/all4kids">
            <Input
              type="text"
              placeholder="facebook.com/all4kids"
              value={facebook}
              onChange={(event) => setFacebook(event.target.value)}
            />
          </Field>

          <Field label="ვებგვერდი">
            <Input
              type="text"
              placeholder="example.ge"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </Field>

          <Field
            label="ფიზიკური მაღაზიის მისამართი"
            hint="თუ მაღაზია გაქვთ, მყიდველს გამოადგება"
          >
            <Input
              type="text"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-gray-800">ლოგო</span>
            <span className="text-xs text-gray-500">
              მაღაზიის სახელთან ერთად გამოჩნდება. სასურველია კვადრატული.
            </span>
            <ImageUploader
              frame
              images={logo}
              max={1}
              onAdd={(id) => setLogo([id])}
              onRemove={() => setLogo([])}
            />
          </div>

          {/* ხელშეკრულება ონლაინ ოფერტაა: ქაღალდი არსად იწერება და თანხმობის
              ერთადერთი კვალი ეს მონიშვნაა. ბმული ახალ ჩანართში იხსნება,
              თორემ შევსებული ფორმა დაიკარგება. */}
          <Checkbox
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          >
            ვეთანხმები{" "}
            <a
              href="/vendor-terms"
              target="_blank"
              rel="noopener"
              className="font-medium text-secondary-700 hover:underline"
            >
              თანამშრომლობის წესებს
            </a>
            : საკომისიოს, გადარიცხვის ვადასა და დაბრუნების პირობებს.
          </Checkbox>

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" full disabled={submitting}>
            {submitting ? "იგზავნება" : "განაცხადის გაგზავნა"}
          </Button>
        </form>
      </Card>
    </Container>
  );
}
