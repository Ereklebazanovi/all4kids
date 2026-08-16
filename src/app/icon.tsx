import { brandMark } from "@/lib/server/brand-mark";

/* ბრაუზერის ჩანართის ხატულა.

   აქამდე აქ Next.js-ის ნაგულისხმევი `favicon.ico` იდგა, ანუ ჩანართში
   ჩარჩენილი იყო ფრეიმვორკის ლოგო. დაინსტალირებულ აპლიკაციასა და ჩანართს
   ერთი და იგივე ნიშანი უნდა ჰქონდეთ. */

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  // პატარა ზომაზე მომრგვალება ოდნავ რბილია, თორემ კუთხეები იკარგება
  return brandMark({ size: 32, radius: 7 });
}
