import {
  AtSign,
  ExternalLink,
  Globe,
  MessageCircle,
  Phone,
  type LucideIcon,
} from "lucide-react";
import { contactLinks, type ContactChannel } from "@/lib/contact-links";
import type { VendorContacts } from "@/types";

/**
 * სწრაფი საკონტაქტო ღილაკები სერვისზე (დანართი 2.2).
 *
 * სერვისზე გადახდა საიტზე არ ხდება და ჯავშანი ლიდია, ანუ მთელი გარიგება
 * იმ ერთ ზარზე ან ერთ მიმოწერაზეა დამოკიდებული, რომელიც ამის შემდეგ
 * მოხდება. ფორმა კარგია მაშინ, როცა მშობელი პასუხს დაელოდება, მაგრამ
 * ხშირად მას ერთი კითხვა აქვს („შაბათს თავისუფალი ხართ?"), და ასეთ დროს
 * ლოდინი უბრალოდ დაკარგული ლიდია.
 *
 * ბრენდის ფერები განზრახ არ არის: WhatsApp-ის მწვანე და Viber-ის იისფერი
 * ტოკენების ნაკრებში არ არსებობს და მათი ხელით ჩაწერა დიზაინის სისტემას
 * არღვევს. სახელი წარწერაშია, ანუ ცნობადობა ისედაც ადგილზეა.
 */
const ICONS: Record<ContactChannel, LucideIcon> = {
  phone: Phone,
  whatsapp: MessageCircle,
  viber: MessageCircle,
  facebook: ExternalLink,
  instagram: AtSign,
  website: Globe,
};

export default function ServiceContacts({
  contacts,
}: {
  contacts: VendorContacts;
}) {
  const links = contactLinks(contacts);
  if (links.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="label-caps text-gray-500">პირდაპირი კონტაქტი</p>
      <div className="flex flex-wrap gap-2">
        {links.map((link) => {
          const Icon = ICONS[link.channel];
          return (
            <a
              key={link.channel}
              href={link.href}
              {...(link.external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className="tnum flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50"
            >
              <Icon size={14} className="shrink-0 text-gray-500" />
              {link.label}
            </a>
          );
        })}
      </div>
    </div>
  );
}
