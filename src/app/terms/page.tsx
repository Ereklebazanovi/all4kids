import type { Metadata } from "next";
import LegalDocument from "@/components/legal/LegalDocument";
import { terms } from "@/content/legal/terms";

export const metadata: Metadata = {
  title: "წესები და პირობები",
  description:
    "შეკვეთის გაფორმების, გადახდის, მიწოდების, გაუქმებისა და თანხის დაბრუნების წესები all4kids.ge-ზე.",
};

export default function TermsPage() {
  return <LegalDocument doc={terms} />;
}
