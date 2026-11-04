"use client";

import { useEffect, useState, type FormEvent } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { savePayoutAccount } from "@/services/payout-account";
import { Landmark, ShieldCheck, Truck } from "lucide-react";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { getVendorProfile } from "@/services/finance";
import { DEFAULT_SETTINGS, getSettings } from "@/services/settings";
import ImageUploader from "@/components/ImageUploader";
import { checkIban, formatIban } from "@/lib/identifiers";
import { DELIVERY_DAYS, PLATFORM_DELIVERY_DAYS } from "@/lib/delivery";
import { PHONE_ERROR, isValidPhone, phoneDigits } from "@/lib/phone";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import PhoneInput from "@/components/ui/PhoneInput";
import { Card, Notice, SectionHeading, Skeleton } from "@/components/ui/Surface";
import type { DeliveryDays, PlatformSettings, Vendor } from "@/types";

export default function VendorProfilePage() {
  const { firebaseUser } = useAuth();
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  const [businessName, setBusinessName] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [viber, setViber] = useState("");
  const [instagram, setInstagram] = useState("");
  const [facebook, setFacebook] = useState("");
  const [website, setWebsite] = useState("");
  const [address, setAddress] = useState("");
  const [logo, setLogo] = useState<string[]>([]);

  const [iban, setIban] = useState("");
  const [accountHolder, setAccountHolder] = useState("");

  const [tbilisiFee, setTbilisiFee] = useState("");
  const [regionFee, setRegionFee] = useState("");
  const [freeOver, setFreeOver] = useState("");
  /* ცარიელი სტრიქონი ნიშნავს „პლატფორმის ვადით" და არა შეცდომას, ანუ
     `select`-ის ცარიელი ვარიანტი სრულფასოვანი არჩევანია. */
  const [daysTbilisi, setDaysTbilisi] = useState("");
  const [daysRegions, setDaysRegions] = useState("");

  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorProfile(firebaseUser.uid)
      .then((found) => {
        if (!found) return;
        setVendor(found);
        setBusinessName(found.businessName);
        setDescription(found.description ?? "");
        // ძველი ჩანაწერი შეიძლება ჰარებით ან პრეფიქსით იდოს
        setPhone(phoneDigits(found.contacts?.phone ?? ""));
        setWhatsapp(phoneDigits(found.contacts?.whatsapp ?? ""));
        setViber(phoneDigits(found.contacts?.viber ?? ""));
        setInstagram(found.contacts?.instagram ?? "");
        setFacebook(found.contacts?.facebook ?? "");
        setWebsite(found.website ?? "");
        setAddress(found.address ?? "");
        setLogo(found.logoUrl ? [found.logoUrl] : []);
        setIban(found.payout ? formatIban(found.payout.iban) : "");
        setAccountHolder(found.payout?.accountHolder ?? "");

        /* ძველ ვენდორს ზონები არ აქვს: მაშინ ერთზონიანი ტარიფი ორივე ველში
           ჩაიწერება, ანუ ქცევა უცვლელი რჩება, სანამ თავად არ შეასწორებს. */
        const legacy = found.deliveryFee?.toString() ?? "";
        setTbilisiFee(found.delivery?.tbilisi?.toString() ?? legacy);
        setRegionFee(found.delivery?.regions?.toString() ?? legacy);
        setFreeOver(found.delivery?.freeOver?.toString() ?? "");
        setDaysTbilisi(found.delivery?.daysTbilisi ?? "");
        setDaysRegions(found.delivery?.daysRegions ?? "");
      })
      .catch(() => {});
  }, [firebaseUser]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!firebaseUser) return;
    setError("");
    setSaved("");

    /* მიტანის ჭერი. საკომისიო მხოლოდ პროდუქციის ღირებულებიდან ითვლება,
       ანუ ფასის მიტანაში გადატანა მისი გვერდის ავლის მარტივი გზა იქნებოდა.
       ვენდორის წესების 6.7 ამას კრძალავს, ეს შემოწმება კი აღასრულებს. */
    const max = settings?.maxDeliveryFee ?? DEFAULT_SETTINGS.maxDeliveryFee;
    for (const value of [tbilisiFee, regionFee]) {
      const fee = value.trim() === "" ? null : Number(value);
      if (fee !== null && (!Number.isFinite(fee) || fee < 0 || fee > max)) {
        setError(
          `მიტანის ტარიფი 0-დან ${max} ლარამდე უნდა იყოს. ტარიფი რეალურ ხარჯს უნდა შეესაბამებოდეს და პროდუქტის ფასს ვერ ჩაანაცვლებს.`
        );
        return;
      }
    }

    /* საკონტაქტო ნომერი მაღაზიის საჯარო ნომერია: ის პროდუქტის გვერდზე
       დგას და მყიდველი სწორედ მას რეკავს. */
    if (!isValidPhone(phone)) {
      setError(PHONE_ERROR);
      return;
    }

    /* ანგარიშის ნომერი არჩევითია, მაგრამ თუ შევსებულია, სწორი უნდა იყოს.
       ერთი შეცვლილი ციფრი ნიშნავს, რომ ფული სხვის ანგარიშზე მიდის და
       უკან აღარ ბრუნდება, ამიტომ ჩეკსუმაც მოწმდება და არა მხოლოდ სიგრძე. */
    let payout: Vendor["payout"] | undefined;
    /* შევსებული ანგარიშის წაშლა არ შეიძლება (j6-vendor V5). ადრე ორივე
       ველის გასუფთავება „შენახულია"-ს წერდა, ძველი ანგარიში კი ბაზაში
       რჩებოდა და შემოსავალი ისევ მასზე მიდიოდა. წაშლა არც სწორი პასუხია:
       ფული სადღაც უნდა გადაირიცხოს, ამიტომ ანგარიში მხოლოდ იცვლება.
       იგივე წესი `firestore.rules`-შიც დგას. */
    if (vendor?.payout?.iban && !iban.trim() && !accountHolder.trim()) {
      setError(
        "საბანკო ანგარიშის წაშლა არ შეიძლება: მასზე გადმოირიცხება თქვენი შემოსავალი. თუ ანგარიში შეიცვალა, ჩაწერეთ ახალი."
      );
      return;
    }
    if (iban.trim() || accountHolder.trim()) {
      const checked = checkIban(iban);
      if ("error" in checked) {
        setError(checked.error);
        return;
      }
      if (!accountHolder.trim()) {
        setError("შეიყვანეთ ანგარიშის მფლობელის სახელი");
        return;
      }
      payout = {
        iban: checked.value,
        accountHolder: accountHolder.trim(),
        updatedAt: Date.now(),
      };
    }

    setBusy(true);

    /* ანგარიში ცალკე და სერვერზე: ბრაუზერს მისი ჩაწერა აღარ შეუძლია
       (`firestore.rules`), სერვერი კი ცვლილებას ადმინსაც და მფლობელსაც
       ატყობინებს. უცვლელი არ იგზავნება, თორემ ყოველი შენახვა ცრუ
       გაფრთხილებას გააგზავნიდა. სერვერის უარი (მაგალითად, ანგარიშის
       ნომერი) ზუსტად იმ ტექსტით ჩანს, რაც სერვერმა თქვა. */
    let savedPayout = vendor?.payout;
    if (
      payout &&
      (payout.iban !== vendor?.payout?.iban ||
        payout.accountHolder !== vendor?.payout?.accountHolder)
    ) {
      try {
        savedPayout = (await savePayoutAccount(payout.iban, payout.accountHolder)).payout;
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "საბანკო ანგარიში ვერ შეინახა. სცადეთ ხელახლა.");
        setBusy(false);
        return;
      }
    }

    try {
      /* ცვლილება ცალკე ცვლადში და არა პირდაპირ `updateDoc`-ში.

         მიზეზი ბაგი იყო: გვერდი `vendor`-ს მხოლოდ ჩატვირთვისას კითხულობს,
         ანუ შენახვის შემდეგ ის მოძველებული რჩებოდა. ვენდორი ანგარიშის
         ნომერს წერდა, ხედავდა „შენახულია"-ს და **იქვე, იმავე ეკრანზე**
         კითხულობდა „საბანკო ანგარიში შევსებული არ არის". ბაზაში ყველაფერი
         სწორად იწერებოდა, მხოლოდ ეკრანი ტყუოდა, რაც უარესია: ადამიანი
         ასკვნის, რომ შენახვა არ მუშაობს, და თავიდან წერს.

         იგივე ობიექტი მიდის ბაზაშიც და ეკრანზეც, ანუ ორი წყარო ვეღარ
         დაშორდება. */
      const patch = {
        businessName: businessName.trim(),
        description: description.trim(),
        contacts: {
          phone: phoneDigits(phone),
          ...(phoneDigits(whatsapp) ? { whatsapp: phoneDigits(whatsapp) } : {}),
          ...(phoneDigits(viber) ? { viber: phoneDigits(viber) } : {}),
          ...(instagram.trim() ? { instagram: instagram.trim() } : {}),
          ...(facebook.trim() ? { facebook: facebook.trim() } : {}),
        },
        website: website.trim(),
        address: address.trim(),
        logoUrl: logo[0] ?? "",
        /* ცარიელი ველი თბილისზე ნიშნავს „ნაგულისხმევი", რეგიონებზე კი
           „არ მიმაქვს". ეს ორი სხვადასხვა რამაა და ნულთანაც არ ერევა:
           ნული უფასო მიტანაა. */
        delivery: {
          tbilisi: tbilisiFee.trim() === "" ? null : Number(tbilisiFee),
          regions: regionFee.trim() === "" ? null : Number(regionFee),
          freeOver: freeOver.trim() === "" ? null : Number(freeOver),
          /* ვადაზეც იგივე წესი: ცარიელი ველი პლატფორმის ვადას ნიშნავს,
             რომელსაც ხელშეკრულების 8.5 ისედაც გვპირდება. */
          daysTbilisi: daysTbilisi === "" ? null : (daysTbilisi as DeliveryDays),
          daysRegions: daysRegions === "" ? null : (daysRegions as DeliveryDays),
        },
        updatedAt: Date.now(),
      };

      await updateDoc(doc(db, COLLECTIONS.vendors, firebaseUser.uid), patch);
      setVendor((current) =>
        current ? { ...current, ...patch, ...(savedPayout ? { payout: savedPayout } : {}) } : current
      );
      setSaved("შენახულია");
      if (savedPayout) setIban(formatIban(savedPayout.iban));
    } catch {
      setError("შენახვა ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setBusy(false);
    }
  }

  if (!vendor) {
    return (
      <>
        <PanelHeading title="მაღაზიის პროფილი" />
        <Skeleton className="h-72" />
      </>
    );
  }

  const legalLabel =
    vendor.legalType === "company" ? "იურიდიული პირი" : "ფიზიკური პირი";

  return (
    <>
      <PanelHeading
        title="მაღაზიის პროფილი"
        /* ვარსკვლავის ახსნა სათაურშივე: მისი მნიშვნელობა თავისთავად
           ცხადი არ არის და მის გარეშე ფორმა ისე გამოიყურება, თითქოს
           არცერთი ველი სავალდებულო არ იყოს. */
        description="ამ ინფორმაციას მყიდველი ხედავს პროდუქტისა და შეკვეთის გვერდზე. ვარსკვლავით (*) მონიშნული ველები სავალდებულოა."
      />

      {/* ანგარიშის გარეშე გადარიცხვა არ ტარდება, ანუ ეს არ არის რჩევა.
          ვენდორმა ეს პირველივე შესვლისას უნდა დაინახოს. */}
      {!vendor.payout && (
        <div className="mb-6">
          <Notice tone="pending">
            საბანკო ანგარიში შევსებული არ არის. სანამ არ შეავსებთ, გაყიდული
            თანხის გადარიცხვა ვერ მოხერხდება.
          </Notice>
        </div>
      )}

      <form onSubmit={save} className="flex flex-col gap-8">
        <section className="flex flex-col gap-4">
          <SectionHeading title="მაღაზია" />

          <Card className="flex flex-col gap-4 p-5">
            <Field label="მაღაზიის სახელი" required>
              <Input
                type="text"
                required
                minLength={2}
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
              />
            </Field>

            <Field label="აღწერა" hint="რას ყიდით და რით გამოირჩევით">
              <Textarea
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-gray-800">ლოგო</span>
              <ImageUploader
                frame
                images={logo}
                max={1}
                onAdd={(id) => setLogo([id])}
                onRemove={() => setLogo([])}
              />
            </div>
          </Card>
        </section>

        {/* ღუზები: მზაობის შეხსენება პირდაპირ იმ ბლოკზე ჩამოიყვანს,
            რომელიც შესავსებია, და არა გვერდის თავში. */}
        <section id="contact" className="flex flex-col gap-4 scroll-mt-24">
          <SectionHeading title="კონტაქტი" />

          <Card className="grid gap-4 p-5 sm:grid-cols-2">
            <Field
              label="ტელეფონი"
              required
              hint="მყიდველი ამ ნომერს პროდუქტის გვერდზე ხედავს"
              error={
                phone.length > 0 && !isValidPhone(phone) ? PHONE_ERROR : undefined
              }
            >
              <PhoneInput value={phone} onChange={setPhone} required />
            </Field>
            {/* ეს ოთხი ველი სერვისის გვერდზე ღილაკებად იხატება. ნომრები
                `PhoneInput`-ით ივსება და არა თავისუფალი ტექსტით: wa.me და
                viber ბმულს ციფრები სჭირდება და არა „555 12 34 56". */}
            <Field label="WhatsApp" hint="ნომერი, რომელზეც WhatsApp გაქვთ">
              <PhoneInput value={whatsapp} onChange={setWhatsapp} />
            </Field>
            <Field label="Viber" hint="ნომერი, რომელზეც Viber გაქვთ">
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
            <Field label="Facebook" hint="მაგალითად facebook.com/all4kids">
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
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </Field>
            <Field label="მაღაზიის მისამართი">
              <Input
                type="text"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </Field>
          </Card>
        </section>

        {/* --- მიტანა ზონებით ---
            ერთი ტარიფი ქართულ რეალობას არ შეესაბამებოდა: თბილისში მიტანა და
            ქუთაისში მიტანა ერთი ფასი არ არის. ორი ზონა კი ვენდორს ერთ წუთში
            შესავსებია, სამოცი ქალაქის სია კი არასდროს შეივსებოდა. */}
        <section className="flex flex-col gap-4">
          <SectionHeading title="მიტანა" id="delivery" />

          <Card className="flex flex-col gap-4 p-5">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-gray-600">
              <Truck size={16} className="mt-0.5 shrink-0 text-gray-400" />
              მიტანის საფასური მთლიანად თქვენ გრჩებათ: საკომისიო მას არ
              ეხება. ფასსაც და ვადასაც მყიდველი ხედავს პროდუქტის გვერდზე,
              კალათაში და შეკვეთის გაფორმებისას, ქალაქის არჩევისთანავე.
              ვადა შეკვეთაზე ფიქსირდება, ანუ მოგვიანებით შეცვლა უკვე
              გაფორმებულ შეკვეთებს აღარ შეეხება.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="თბილისში, ₾"
                hint="ცარიელი ველი ნიშნავს პლატფორმის ნაგულისხმევ ტარიფს"
              >
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={tbilisiFee}
                  onChange={(event) => setTbilisiFee(event.target.value)}
                />
              </Field>

              <Field
                label="რეგიონებში, ₾"
                hint="ცარიელი ველი ნიშნავს, რომ რეგიონებში არ მიგაქვთ"
              >
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={regionFee}
                  onChange={(event) => setRegionFee(event.target.value)}
                />
              </Field>

              {/* ვადა ტარიფის ქვეშ და ზონაზე მიბმული: მაღაზია, რომელიც
                  თბილისში მეორე დღეს ზიდავს და ქუთაისში კვირაში, ერთი
                  მნიშვნელობით ამას ვერ იტყოდა. სია ფიქსირებულია, თორემ
                  ერთ სვეტში „1-2 დღე", „1-2 სამუშაო დღე" და „სწრაფად"
                  ერთი და იმავე ვადის სამი ჩანაწერი გამოვიდოდა. */}
              <Field
                label="ვადა თბილისში"
                hint={`ცარიელი ველი ნიშნავს პლატფორმის ვადას: ${PLATFORM_DELIVERY_DAYS.tbilisi} სამუშაო დღე. ცვლილება მხოლოდ ახალ შეკვეთებს ეხება.`}
              >
                <Select
                  value={daysTbilisi}
                  onChange={(event) => setDaysTbilisi(event.target.value)}
                >
                  <option value="">
                    პლატფორმის ვადა, {PLATFORM_DELIVERY_DAYS.tbilisi} სამუშაო
                    დღე
                  </option>
                  {DELIVERY_DAYS.map((days) => (
                    <option key={days} value={days}>
                      {days} სამუშაო დღე
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="ვადა რეგიონებში"
                hint={`ცარიელი ველი ნიშნავს პლატფორმის ვადას: ${PLATFORM_DELIVERY_DAYS.regions} სამუშაო დღე. ცვლილება მხოლოდ ახალ შეკვეთებს ეხება.`}
              >
                <Select
                  value={daysRegions}
                  onChange={(event) => setDaysRegions(event.target.value)}
                >
                  <option value="">
                    პლატფორმის ვადა, {PLATFORM_DELIVERY_DAYS.regions} სამუშაო
                    დღე
                  </option>
                  {DELIVERY_DAYS.map((days) => (
                    <option key={days} value={days}>
                      {days} სამუშაო დღე
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {/* წარწერა და მინიშნება ერთად ხსნიდნენ მხოლოდ იმას, რა მოხდება
                ცარიელზე, თავად პირობას კი არა. ვენდორი ვერ ხვდებოდა, რას
                ნიშნავს „ამ თანხიდან", ამიტომ ახლა მაგალითი წერია. */}
            <Field
              label="უფასო მიტანა ამ თანხის ზემოთ, ₾"
              hint="მაგალითად 150: ვინც 150 ლარზე მეტს იყიდის, მიტანას აღარ გადაიხდის. ცარიელი ველი ნიშნავს, რომ ასეთი პირობა არ გაქვთ"
            >
              <Input
                type="number"
                min={0}
                step="1"
                className="sm:w-48"
                value={freeOver}
                onChange={(event) => setFreeOver(event.target.value)}
              />
            </Field>

            {!regionFee.trim() && (
              <Notice tone="pending">
                რეგიონებში მიტანა გამორთულია. თბილისის გარეთ მყიდველი თქვენს
                ნივთებს ვერ შეიძენს.
              </Notice>
            )}
          </Card>
        </section>

        <section className="flex flex-col gap-4">
          <SectionHeading title="ანგარიშსწორება" id="payout" />

          <Card className="flex flex-col gap-4 p-5">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-gray-600">
              <Landmark size={16} className="mt-0.5 shrink-0 text-gray-400" />
              გაყიდული თანხა საკომისიოს გამოკლებით სწორედ ამ ანგარიშზე
              ჩაირიცხება. ანგარიში თქვენს სახელზე ან თქვენი კომპანიის სახელზე
              უნდა იყოს.
            </p>

            {/* `required` განზრახ არ უწერია, თუმცა ეს ველი გაყიდვისთვის
                აუცილებელია. მიზეზი ისაა, რომ ის ბრაუზერს შენახვას
                მთლიანად შეაჩერებინებდა: ვენდორს მაღაზიის სახელის
                შეცვლაც ვეღარ შეეძლებოდა, სანამ ანგარიშს არ შეავსებდა.
                ამიტომ ვალდებულება მინიშნებაში წერია და ბარიერი იქ დგას,
                სადაც მას ნამდვილი აზრი აქვს: პროდუქტის გამოქვეყნებაზე
                (`readinessGaps`). */}
            <Field
              label="ანგარიშის ნომერი (IBAN)"
              hint="GE-ით იწყება, სულ 22 სიმბოლო. გადარიცხვისთვის სავალდებულოა."
            >
              <Input
                type="text"
                placeholder="GE00XX0000000000000000"
                value={iban}
                onChange={(event) => setIban(event.target.value)}
              />
            </Field>

            <Field
              label="ანგარიშის მფლობელი"
              hint="ისე, როგორც ბანკშია რეგისტრირებული. გადარიცხვისთვის სავალდებულოა."
            >
              <Input
                type="text"
                value={accountHolder}
                onChange={(event) => setAccountHolder(event.target.value)}
              />
            </Field>
          </Card>
        </section>

        {/* იურიდიული მონაცემები მხოლოდ საკითხავია: ადმინმა ისინი
            დამტკიცებისას შეამოწმა და მათი ჩუმად შეცვლა არ უნდა შეიძლებოდეს.
            იმავეს წესებიც იცავს და არა მხოლოდ ეს ეკრანი. */}
        <section className="flex flex-col gap-4">
          <SectionHeading title="იურიდიული მონაცემები" />

          <Card className="flex flex-col gap-2.5 p-5">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-gray-600">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gray-400" />
              ეს მონაცემები დამოწმებულია და მათ მხოლოდ ადმინისტრაცია ცვლის.
              შეცდომის შემთხვევაში დაგვიკავშირდით.
            </p>

            <dl className="tnum mt-1 grid gap-2 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-gray-500">ტიპი</dt>
                <dd className="text-gray-900">{legalLabel}</dd>
              </div>
              <div>
                <dt className="text-gray-500">დასახელება</dt>
                <dd className="text-gray-900">{vendor.legalName || "არ არის"}</dd>
              </div>
              <div>
                <dt className="text-gray-500">
                  {vendor.legalType === "company"
                    ? "საიდენტიფიკაციო კოდი"
                    : "პირადი ნომერი"}
                </dt>
                <dd className="font-mono text-gray-900">
                  {vendor.taxId || "არ არის"}
                </dd>
              </div>
            </dl>
          </Card>
        </section>

        {error && <Notice>{error}</Notice>}
        {saved && <Notice tone="success">{saved}</Notice>}

        <div>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "ინახება" : "შენახვა"}
          </Button>
        </div>
      </form>
    </>
  );
}
