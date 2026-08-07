import Link from "next/link";
import Logo from "@/components/Logo";
import { Container } from "@/components/ui/Surface";

const columns = [
  {
    title: "მაღაზია",
    links: [
      { href: "/products", label: "პროდუქტები" },
      { href: "/cart", label: "კალათა" },
    ],
  },
  {
    title: "პარტნიორებს",
    links: [
      { href: "/become-partner", label: "გახდი პარტნიორი" },
      { href: "/vendor-terms", label: "თანამშრომლობის წესები" },
      { href: "/login", label: "ვენდორის პანელი" },
    ],
  },
  {
    title: "სამართლებრივი",
    links: [
      { href: "/terms", label: "წესები და პირობები" },
      { href: "/privacy", label: "კონფიდენციალურობა" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="mt-20 border-t border-gray-200 bg-white">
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

        <div className="border-t border-gray-200 py-6">
          <p className="text-xs text-gray-500">
            © {new Date().getFullYear()} all4kids.ge. ყველა უფლება დაცულია.
          </p>
        </div>
      </Container>
    </footer>
  );
}
