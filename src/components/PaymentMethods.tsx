/* ==========================================================================
   გადახდის მეთოდები.

   ბანკი ეკვაირინგის განაცხადისას ითხოვს, რომ საიტზე ჩანდეს, რომელი
   ბარათებით ხდება გადახდა და ვინ ამუშავებს მას.

   ლოგოები ჯერ ტექსტია და არა სურათი, განზრახ: Visa-სა და Mastercard-ის
   ნიშნები სასაქონლო ნიშნებია და მათი მიახლოებით დახატვა ბრენდის წესებს
   არღვევს. ოფიციალურ ფაილებს ბანკი ეკვაირინგის დამტკიცებისას გვაძლევს.
   ჩანაცვლება ერთ ადგილას ხდება: ფაილი `public/payments/`-ში ჩადე და
   `logo` ველი შეავსე.
   ========================================================================== */

interface Method {
  /** რა წერია ნიშანზე, სანამ ოფიციალური ფაილი არ გვაქვს */
  name: string;
  /** ალტერნატიული ტექსტი: ეკრანის წამკითხველისთვისაც და ბანკისთვისაც */
  alt: string;
  /** `public/payments/...` ოფიციალური ფაილის ჩადების შემდეგ */
  logo?: string;
  wide?: boolean;
}

const methods: Method[] = [
  { name: "VISA", alt: "Visa ბარათით გადახდა" },
  { name: "Mastercard", alt: "Mastercard ბარათით გადახდა", wide: true },
  {
    name: "საქართველოს ბანკი",
    alt: "გადახდას ამუშავებს საქართველოს ბანკი",
    wide: true,
  },
];

/**
 * `align` მხოლოდ იმიტომ არსებობს, რომ ეს ბლოკი ორ სხვადასხვა სიგანეში
 * დგას. ფუტერში და ვიწრო სვეტში ის მარჯვენა კიდეს ეკვრის, checkout-ის
 * ფორმაში კი გადახდის ღილაკის ქვეშ დგას, სადაც მარჯვნივ გადაწეული
 * ნიშნები ღილაკს მოწყვეტილი ჩანს.
 */
export default function PaymentMethods({
  align = "end",
}: {
  align?: "start" | "end";
}) {
  return (
    <div
      className={`flex flex-col gap-2 ${align === "end" ? "sm:items-end" : ""}`}
    >
      <ul
        aria-label="გადახდის მეთოდები"
        className="flex flex-wrap items-center gap-2"
      >
        {methods.map((method) => (
          <li
            key={method.name}
            className={`flex h-8 items-center justify-center rounded-md border border-gray-200 bg-white px-3 ${
              method.wide ? "" : "min-w-14"
            }`}
          >
            {method.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={method.logo}
                alt={method.alt}
                className="h-4 w-auto"
                loading="lazy"
              />
            ) : (
              <span
                aria-label={method.alt}
                className="text-xs font-semibold tracking-wide text-gray-700"
              >
                {method.name}
              </span>
            )}
          </li>
        ))}
      </ul>

      {/* ეს წინადადება პირობების 7.3-ს იმეორებს და სიმართლეა ინტეგრაციამდეც:
          ბარათის ველები ბანკის გვერდზე ივსება და ჩვენამდე არ აღწევს. */}
      <p className="text-xs text-gray-500">
        ბარათის მონაცემები ჩვენამდე არ აღწევს
      </p>
    </div>
  );
}
