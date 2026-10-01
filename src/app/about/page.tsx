import type { Metadata } from "next";
import Link from "next/link";
import { Card, Container, SectionHeading } from "@/components/ui/Surface";
import { COMPANY } from "@/content/legal/company";

const description =
  "all4kids.ge არის პირველი ქართული მრავალვენდორიანი ეკოსისტემა, რომელიც აერთიანებს ბავშვთა პროდუქტებისა და სერვისების სანდო მიმწოდებლებს ერთ ციფრულ სივრცეში.";

export const metadata: Metadata = {
  title: "ჩვენ შესახებ",
  description,
  alternates: { canonical: "/about" },
};

const principles = [
  {
    title: "ავტორიზებული გამყიდველები",
    text: "პლატფორმაზე პროდუქციისა და სერვისების განთავსება ხდება მხოლოდ წინასწარი იდენტიფიკაციისა და ადმინისტრაციული მოდერაციის გავლის შემდეგ. ჩვენ ვთანამშრომლობთ როგორც ოფიციალურ კომპანიებთან, ისე მცირე საოჯახო სახელოსნოებთან.",
  },
  {
    title: "ერთიანი კალათა (Split Cart)",
    text: "მშობელს შეუძლია შეარჩიოს ნივთები სხვადასხვა მაღაზიიდან და გადაიხადოს ერთიანი, უსაფრთხო საბანკო გადახდით. სისტემა შეკვეთას ავტომატურად ანაწილებს შესაბამის გამყიდველებთან, რაც უზრუნველყოფს სწრაფ შეფუთვასა და გამჭვირვალე მიწოდებას.",
  },
  {
    title: "14-დღიანი დაბრუნების გარანტია",
    text: "ჩვენ მკაცრად ვიცავთ „მომხმარებლის უფლებების დაცვის შესახებ“ საქართველოს კანონს. 30 ლარზე მეტი ღირებულების ნივთებზე მომხმარებელს შეუძლია ჩაბარებიდან 14 კალენდარული დღის განმავლობაში, მიზეზის მითითების გარეშე, მოითხოვოს დაბრუნება, კანონით გათვალისწინებული გამონაკლისებისა და დაბრუნების პირობების დაცვით.",
    href: "/terms#muxli-10",
    linkLabel: "დაბრუნების პირობები",
  },
];

const companyDetails = [
  { label: "კომპანიის დასახელება", value: `${COMPANY.legalName} (${COMPANY.englishName})` },
  { label: "საიდენტიფიკაციო კოდი (ს/კ)", value: COMPANY.taxId },
  { label: "დირექტორი", value: COMPANY.director },
  { label: "იურიდიული მისამართი", value: COMPANY.address },
  { label: "ოფიციალური ელფოსტა", value: COMPANY.email, href: `mailto:${COMPANY.email}` },
  { label: "ტექნიკური მხარდაჭერა", value: COMPANY.supportEmail, href: `mailto:${COMPANY.supportEmail}` },
  { label: "საკონტაქტო ტელეფონი", value: COMPANY.phone, href: `tel:${COMPANY.phone.replace(/\s/g, "")}` },
  { label: "სამუშაო საათები", value: COMPANY.workingHours },
];

const textLink =
  "text-primary-700 underline underline-offset-4 transition-colors hover:text-primary-800";

export default function AboutPage() {
  return (
    <>
      <section aria-labelledby="about-title" className="arc-b bg-white py-12 sm:py-16">
        <Container>
          <div className="max-w-4xl border-l-4 border-leaf-200 pl-5 sm:pl-8">
            <p className="label-caps mb-5 text-gray-600">პლატფორმის შესახებ</p>
            <h1 id="about-title" className="text-3xl leading-snug font-semibold text-gray-900 sm:text-4xl">
              ყველაფერი ბავშვებისთვის, შემოწმებული ქართული მაღაზიებიდან
            </h1>
            <p className="mt-6 max-w-3xl text-base leading-relaxed text-gray-600 sm:text-lg">
              {description}
            </p>
          </div>
        </Container>
      </section>

      <Container className="space-y-12 pt-10 sm:space-y-16 sm:pt-14">
        <section aria-labelledby="principles-title" className="space-y-6">
          <SectionHeading title="როგორ მუშაობს all4kids.ge" id="principles-title" />
          <div className="grid gap-5 lg:grid-cols-3">
            {principles.map((principle) => (
              <Card key={principle.title} className="flex flex-col border-t-4 border-t-leaf-200 p-6 sm:p-7">
                <h3 className="text-lg leading-snug font-semibold text-gray-900">
                  {principle.title}
                </h3>
                <p className="mt-4 text-sm leading-relaxed text-gray-600">
                  {principle.text}
                </p>
                {principle.href && (
                  <Link href={principle.href} className={`${textLink} mt-5 self-start text-sm font-medium`}>
                    {principle.linkLabel}
                  </Link>
                )}
              </Card>
            ))}
          </div>
        </section>

        <section aria-labelledby="community-title" className="space-y-6 border-y border-leaf-200 bg-leaf-100 px-5 py-8 sm:px-8 sm:py-10">
          <SectionHeading title="გაზიარების სივრცე: ზრუნვა და ურთიერთდახმარება" id="community-title" />
          <p className="max-w-4xl text-base leading-relaxed text-gray-700">
            all4kids.ge არ არის მხოლოდ კომერციული პლატფორმა. ჩვენ შევქმენით
            მშობლების ურთიერთდახმარების უფასო სივრცე, სადაც შესაძლებელია ნივთების
            გაჩუქება ან საჭირო ნივთის მოძიება. ეს ინიციატივა ემსახურება ოჯახური
            ხარჯების შემცირებასა და ნივთების მეორად, პასუხისმგებლიან გამოყენებას.
          </p>
          <Link href="/community" className={`${textLink} inline-block text-sm font-medium`}>
            გაზიარების სივრცე
          </Link>
        </section>

        <section aria-labelledby="company-title" className="space-y-6">
          <SectionHeading title="იურიდიული ინფორმაცია და კონტაქტი" id="company-title" />
          <p className="text-base leading-relaxed text-gray-700">
            პლატფორმის ადმინისტრირებასა და ტექნიკურ მხარდაჭერას უზრუნველყოფს შპს
            „ინოვაჰელიქსი“.
          </p>
          <Card className="overflow-hidden">
            <dl className="divide-y divide-gray-200">
              {companyDetails.map((detail) => (
                <div key={detail.label} className="grid gap-2 px-5 py-4 sm:grid-cols-3 sm:gap-6 sm:px-7">
                  <dt className="text-sm font-medium text-gray-600">{detail.label}</dt>
                  <dd className="tnum min-w-0 break-words text-sm leading-relaxed text-gray-900 sm:col-span-2">
                    {detail.href ? (
                      <a href={detail.href} className={textLink}>{detail.value}</a>
                    ) : detail.value}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </section>
      </Container>
    </>
  );
}

