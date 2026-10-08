import { gel } from "@/lib/format";

/*
 * შეკვეთის ფულის შეჯამება მყიდველისთვის, ერთი კომპონენტი ორივე გვერდზე
 * (`/o/{code}` და `/orders`).
 *
 * ადრე ორივე მხოლოდ თავდაპირველ ჯამს წერდა. ერთი მაღაზიის გაუქმების შემდეგ
 * მყიდველი ისევ 152-ს ხედავდა, 105-ის დაბრუნებასა და დარჩენილ 47-ს კი მხოლოდ
 * შეტყობინებიდან გაიგებდა, თუ ის საერთოდ მიუვიდა. თანხა ქვე-შეკვეთების
 * დაბრუნების ჩანაწერებიდან ითვლება (`sub.refund`), ანუ ზუსტად იქიდან, რაც
 * ბანკს გაეგზავნა.
 */

/** დაბრუნებულის ჯამი ქვე-შეკვეთებიდან, თეთრის სიზუსტით */
export function sumRefunds(amounts: (number | null | undefined)[]): number {
  return Math.round(amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0) * 100) / 100;
}

export default function OrderTotals({
  total,
  refunded,
}: {
  total: number;
  refunded: number;
}) {
  if (refunded <= 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 p-4">
        <span className="text-sm text-gray-600">სულ, მიტანის ჩათვლით</span>
        <span className="tnum text-lg font-bold text-gray-900">{gel(total)}</span>
      </div>
    );
  }

  const remaining = Math.max(0, Math.round((total - refunded) * 100) / 100);
  return (
    <dl className="tnum flex flex-col gap-1.5 border-t border-gray-200 bg-gray-50 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 text-gray-600">
        <dt>გადახდილი, მიტანის ჩათვლით</dt>
        <dd>{gel(total)}</dd>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-gray-600">
        <dt>დაბრუნდა ბარათზე</dt>
        <dd>−{gel(refunded)}</dd>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-1.5">
        <dt className="text-gray-900">საბოლოოდ გადახდილი</dt>
        <dd className="text-lg font-bold text-gray-900">{gel(remaining)}</dd>
      </div>
    </dl>
  );
}

/** გაუქმებული მაღაზიის ნაწილთან: კონკრეტულად რამდენი დაბრუნდა და სად */
export function RefundNote({ amount }: { amount: number }) {
  return (
    <p className="text-sm text-gray-500">
      <span className="tnum font-medium text-gray-700">{gel(amount)}</span>{" "}
      დაბრუნდა იმ ბარათზე, საიდანაც გადაიხადეთ. ბარათზე თანხა ბანკის მიხედვით
      რამდენიმე სამუშაო დღეში ჩანს.
    </p>
  );
}

/**
 * მაღაზიამ თქვა, რომ ამ ნაწილს ვერ გამოგზავნის (j6-flows F5).
 *
 * ადრე მყიდველი ამას ვერ ხედავდა: მისი გაუქმების ღილაკი უბრალოდ ქრებოდა.
 * ტექსტი შედეგს ასახელებს, რადგან ადმინი მაღაზიის გაუქმებაზე უარს არ ამბობს.
 * მაღაზიის მიზეზი არ ჩანს: ის ადმინისთვის იწერება.
 */
export function ShopCancelNote() {
  return (
    <p className="text-sm text-gray-500">
      მაღაზია ამ ნაწილს ვერ გამოგიგზავნით. თანხა იმ ბარათზე დაგიბრუნდებათ,
      საიდანაც გადაიხადეთ; დაბრუნებას ჩვეულებრივ ერთ სამუშაო დღეში ვიწყებთ.
    </p>
  );
}
