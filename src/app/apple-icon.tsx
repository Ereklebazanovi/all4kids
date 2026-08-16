import { brandMark } from "@/lib/server/brand-mark";

/* iOS-ის ეკრანის ხატულა.

   iPhone-ზე „ეკრანზე დამატება" სწორედ ამ სურათს იღებს და მანიფესტს არ
   კითხულობს. მისი გარეშე iOS გვერდის სქრინშოტს იღებდა და ხატულად
   ტექსტიან ლაქას დებდა.

   მომრგვალება ნულია განზრახ: iOS თავად ამრგვალებს კუთხეებს და ჩვენი
   რადიუსი მასზე ზემოდან დაედებოდა თეთრი კუთხეების სახით. */

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return brandMark({ size: 180 });
}
