import type { Metadata } from "next";
import LegalDocument from "@/components/legal/LegalDocument";
import { vendorTerms } from "@/content/legal/vendor";

export const metadata: Metadata = {
  title: "ვენდორთან თანამშრომლობის წესები",
  description:
    "საკომისიო, გადარიცხვის ვადა, მიწოდება, დაბრუნება და ვენდორის ვალდებულებები all4kids.ge-ზე.",
};

export default function VendorTermsPage() {
  return <LegalDocument doc={vendorTerms} />;
}
