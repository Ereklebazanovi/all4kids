import Link from "next/link";
import Logo from "@/components/Logo";
import PaymentMethods from "@/components/PaymentMethods";
import { Container } from "@/components/ui/Surface";
import { COMPANY } from "@/content/legal/company";

const columns = [
  {
    title: "მაღაზია",
    links: [
      { href: "/products", label: "პროდუქტები" },
      { href: "/services", label: "სერვისები" },
      { href: "/blog", label: "ბლოგი" },
      { href: "/community", label: "გაჩუქება და ძებნა" },
      { href: "/cart", label: "კალათა" },
      /* ფუტერი ის ადგილია, სადაც ადამიანი განზრახ ეძებს. ბანერი
         შემთხვევით ჩნდება, ეს ბმული კი ყოველთვის იმავე ადგილას დგას. */
      { href: "/app", label: "აპლიკაცია" },
    ],
  },
  {
    title: "პარტნიორებს",
    links: [
      { href: "/become-partner", label: "გახდით პარტნიორი" },
      { href: "/login", label: "ვენდორის პანელი" },
    ],
  },
  {
    title: "სამართლებრივი",
    links: [
      { href: "/about", label: "ჩვენ შესახებ" },
      { href: "/terms", label: "წესები და პირობები" },
      { href: "/privacy", label: "კონფიდენციალურობა" },
      { href: "/vendor-terms", label: "ვენდორის ხელშეკრულება" },
    ],
  },
];

/* კომპანიის რეკვიზიტები ყველა გვერდზე: ეს ბანკის მოთხოვნაა ეკვაირინგზე
   და მომხმარებელთა უფლებების კანონისაც, რომელიც მოვაჭრის იდენტიფიცირებას
   ითხოვს.

   შეუვსებელი ველი გამოტოვდება და არა იმიტომ, რომ ლამაზი იყოს: ფუტერში
   ნაჩვენები `{{ ს/კ }}` უარესია, ვიდრე მისი არარსებობა, და ბანკის
   შემმოწმებელს პირდაპირ ეუბნება, რომ საიტი მზად არ არის. */
function requisites(): string[] {
  const filled = (value: string, format: (v: string) => string) =>
    value.includes("{{") ? null : format(value);

  return [
    filled(COMPANY.legalName, (v) => v),
    filled(COMPANY.taxId, (v) => `ს/კ ${v}`),
    filled(COMPANY.address, (v) => v),
    filled(COMPANY.phone, (v) => v),
    filled(COMPANY.email, (v) => v),
  ].filter((item): item is string => item !== null);
}

export default function Footer() {
  const details = requisites();

  return (
    <footer className="mt-20 min-w-0 border-t border-gray-200 bg-white">
      <Container>
        <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-3 lg:col-span-2">
            <Logo />
            <p className="max-w-xs text-sm leading-relaxed text-gray-600">
              საბავშვო პროდუქტებისა და სერვისების ქართული მარკეტპლეისი.
              შემოწმებული მაღაზიები, ერთი კალათა, ერთი გადახდა.
            </p>
          </div>

          {columns.map((column) => (
            <div key={column.title} className="flex flex-col gap-3">
              <p className="label-caps text-gray-500">{column.title}</p>
              <ul className="flex flex-col gap-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-gray-700 transition-colors hover:text-primary-600"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-5 border-t border-gray-200 py-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-gray-500">
              © {new Date().getFullYear()} all4kids.ge. ყველა უფლება დაცულია.
            </p>
            {details.length > 0 && (
              <address className="max-w-md text-xs leading-relaxed text-gray-500 not-italic">
                {details.join(" · ")}
              </address>
            )}
          </div>

          <PaymentMethods />
        </div>
      </Container>
    </footer>
  );
}
