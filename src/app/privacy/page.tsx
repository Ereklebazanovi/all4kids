import type { Metadata } from "next";
import LegalDocument from "@/components/legal/LegalDocument";
import { privacy } from "@/content/legal/privacy";

export const metadata: Metadata = {
  title: "კონფიდენციალურობის პოლიტიკა",
  description:
    "რა პერსონალურ მონაცემებს ვამუშავებთ all4kids.ge-ზე, ვის გადავცემთ, რამდენ ხანს ვინახავთ და რა უფლებები გაქვთ.",
};

export default function PrivacyPage() {
  return <LegalDocument doc={privacy} />;
}
