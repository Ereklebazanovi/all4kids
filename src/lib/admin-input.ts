/**
 * ადმინისტრატორის დამატების ფორმის კონტრაქტი, რომელსაც ფორმაც და სერვერიც
 * კითხულობს.
 *
 * პაროლის ზღვარი Firebase-ის ექვსზე მაღალია განზრახ: ეს ანგარიში ვენდორების
 * საბანკო რეკვიზიტებსა და გადარიცხვებს ხედავს, ანუ მისი გამოცნობა ყველაზე
 * ძვირი შეცდომაა პროექტში.
 */
export const MIN_ADMIN_PASSWORD = 10;
export const MAX_ADMIN_NAME = 80;

export interface AdminGrantInput {
  email?: string;
  name?: string;
  password?: string;
}
