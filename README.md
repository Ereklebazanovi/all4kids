# all4kids.ge

ქართული მრავალვენდორიანი მარკეტპლეისი საბავშვო პროდუქტებისა და სერვისებისთვის.

Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind v4 · Firebase (Auth,
Firestore, Admin SDK) · Cloudinary · Zustand

## გაშვება

```bash
npm install
npm run dev
```

**საჭიროა Node 22 ან უფრო ახალი**, ამას თავად `firebase-admin` ითხოვს.

`package.json`-ის `overrides` განზრახ აბრუნებს `jose`-ს მე-4 ვერსიაზე.
მიზეზი: `jwks-rsa` (firebase-admin-ის დამოკიდებულება) `require('jose')`-ს
იძახებს, jose-ის ახალი ვერსია კი მხოლოდ ESM-ია. ლოკალურად ეს მუშაობს,
სერვერლეს გარემოში კი `ERR_REQUIRE_ESM`-ით ვარდება და ყველა სერვერული
გვერდი 500-ს აბრუნებს. **ეს override არ წაშალო.**

საჭიროა `.env.local` შემდეგი ცვლადებით:

```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_PUBLIC_FIREBASE_VAPID_KEY
FIREBASE_ADMIN_PROJECT_ID
FIREBASE_ADMIN_CLIENT_EMAIL
FIREBASE_ADMIN_PRIVATE_KEY
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
CLOUDINARY_API_KEY
CLOUDINARY_API_SECRET
PAYMENT_TEST_MODE
```

`FIREBASE_ADMIN_PRIVATE_KEY` მრავალსტრიქონიანია და `\n`-ებით ინახება.

## Firebase

წესები და ინდექსები რეპოზიტორიაშია და ცალკე უნდა გამოქვეყნდეს:

```bash
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
```

**ინდექსების გარეშე კატალოგის ფილტრები 500-ს აბრუნებს.** კატალოგი ბაზის
მხარეს ფილტრავს, ანუ ყოველ კომბინაციას კომპოზიციური ინდექსი სჭირდება.

ლაივ დომენი უნდა დაემატოს Firebase Console-ში:
Authentication → Settings → Authorized domains. ამის გარეშე Google-ით შესვლა
მხოლოდ ლოკალურად იმუშავებს.

## სტრუქტურა

```
src/app/            გვერდები და Route Handler-ები
src/components/     UI და დომენის კომპონენტები
src/lib/server/     სერვერული ლოგიკა (firebase-admin, ტრანზაქციები)
src/services/       კლიენტის მხარის Firestore ოპერაციები
src/types/          მონაცემთა მოდელები
design/source/      ილუსტრაციების ორიგინალები (საიტზე არ იგზავნება)
```

## საძიებო სისტემები და გაზიარება

სამი ფაილი, სამივე `src/app`-ში: `sitemap.ts`, `robots.ts` და
`opengraph-image.tsx`. Next მათგან `/sitemap.xml`, `/robots.txt` და
გაზიარების სურათს თავად აწყობს.

**მისამართი ერთ ადგილას წერია** (`src/lib/site.ts`). დომენის მიბმის შემდეგ
Vercel-ზე დაამატე `NEXT_PUBLIC_SITE_URL`, მაგალითად `https://all4kids.ge`.
მის გარეშე ის Vercel-ის მთავარ დომენს იღებს, ხოლო თუ ისიც არ არის,
`https://all4kids.ge`-ს. ეს მისამართი sitemap-ში, robots-ში და გაზიარების
ბარათში ერთდროულად ჩნდება.

**გაზიარების სურათი კოდიდან იხატება**, ფერებს `globals.css`-იდან კითხულობს
და შრიფტს `assets/`-იდან. შრიფტი განზრახ არის რეპოში: ის Georgian glyph-ებს
ატარებს და მის გარეშე ტექსტი კვადრატებად დაიხატებოდა. პროდუქტის გვერდს
საკუთარი სურათი აქვს (თავად პროდუქტის ფოტო), ანუ გაზიარებული ნივთი ნივთად
ჩანს და არა ზოგადი ბარათით.

## სამუშაო სკრიპტი

```bash
node --env-file=.env.local backfill-search.mjs        # საძიებო თეგები, ჩვენება
node --env-file=.env.local backfill-search.mjs apply  # საძიებო თეგები, ჩაწერა
```

`searchTokens` სახელის, ბრენდის, კატეგორიისა და თეგების სიტყვების პრეფიქსებია.
წესი `src/lib/search-tokens.mjs`-შია და მას ორივე მხარე კითხულობს: ვენდორის
ფორმაც და სკრიპტებიც. **ველის გარეშე პროდუქტი ძებნაში საერთოდ არ ჩანს**,
რადგან Firestore `array-contains`-ში ასეთ დოკუმენტს არ აბრუნებს.

ბრუნება ძებნის მხარეს წყდება და არა ჩაწერისას: აკრეფილ სიტყვას ეჭრება ცნობილი
დაბოლოება („ბოტასები" → „ბოტას") და ბაზას მიდის ორივე ფორმა. ღერო თავად
სიტყვის პრეფიქსია, ანუ უკვე ჩაწერილ თეგებს ხვდება და backfill არ სჭირდება.

```bash
node search-inflection-check.mjs                              # მხოლოდ ლოგიკა
node --env-file=.env.local search-inflection-check.mjs live   # ბაზაზეც
```

ამოწმებს, რომ მოხრილი ფორმა იმავე პროდუქტებს პოულობს, რასაც სახელობითი.
არაფერს წერს, მხოლოდ კითხულობს, და `live` მთელ გაშვებაზე ~260 დოკუმენტს ჯდება.

```bash
node --env-file=.env.local backfill-suborders.mjs        # მიტანის მონაცემები, ჩვენება
node --env-file=.env.local backfill-suborders.mjs apply  # მიტანის მონაცემები, ჩაწერა
node --env-file=.env.local rules-order-check.mjs         # ვის რა შეუძლია წაიკითხოს
```

`rules-order-check.mjs` წესებს **ცოცხალზე** ამოწმებს: ქმნის ნამდვილ
მომხმარებლებს, იღებს ნამდვილ ტოკენებს და მოთხოვნას ისე აგზავნის, როგორც
ბრაუზერი. Admin SDK აქ არ გამოდგება, ის წესებს გვერდს უვლის. ბოლოს ყველაფერს
თავად შლის. წესების შეცვლის შემდეგ გაუშვი.

ქვე-შეკვეთაში დუბლირებულია მყიდველის სახელი, ტელეფონი, ქალაქი, მისამართი და
მშობელი შეკვეთის გადახდის სტატუსი. ეს ვენდორის პანელს თვითკმარს ხდის: ერთი
მოთხოვნა ორის ნაცვლად, და მშობელი შეკვეთის კითხვა, სადაც მყიდველის ელფოსტა
და სხვა გამყიდველების ვინაობა წერია, აღარ სჭირდება. **ველების გარეშე
ქვე-შეკვეთა ვენდორის სიაში არ ჩანს**, რადგან Firestore მოთხოვნაში არ
აბრუნებს დოკუმენტს, რომელსაც ველი ფიზიკურად არ აქვს.

```bash
node seed-catalog.mjs backfill   # ფილტრაციის ველების შევსება ძველ პროდუქტებში
node seed-catalog.mjs photos     # ფოტოების რუკის დამახსოვრება
node seed-catalog.mjs seed       # სატესტო კატალოგი: 6 მაღაზია, ~290 პროდუქტი
node seed-catalog.mjs clean      # მათი წაშლა
```

შიგთავსი (სახელები, ფასების დიაპაზონები, ასაკები, ბრენდები, მაღაზიები)
`seed-data.mjs`-შია. თითო კატეგორიას საკუთარი ფასის დიაპაზონი აქვს, რადგან
ფილტრის დაპროექტება მონაცემზეა დამოკიდებული: თუ წიგნიც და ეტლიც ერთ
შემთხვევით დიაპაზონშია, ფასის ფილტრი ლამაზად გამოიყურება და არაფერს ამბობს.

გენერაცია დეტერმინისტულია: ერთი და იგივე თესლი ერთსა და იმავე კატალოგს
იძლევა, ანუ ინტერფეისის ცვლილება მონაცემის ცვლილებას არ აირევა.

`photos` ცალკეა იმიტომ, რომ Cloudinary-ს დემო-ფოტოები პროდუქტებზეა მიბმული
და `clean` მათ პროდუქტებთან ერთად წაშლიდა. რუკა `seed-photos.json`-ში ინახება
და გასუფთავებას გადაურჩება. თანმიმდევრობა ხელახლა თესვისას:

```bash
node seed-catalog.mjs photos
node seed-catalog.mjs clean
node seed-catalog.mjs seed
```

ერთი პროდუქტის ფოტოს შესაცვლელად ერთი ბრძანება კმარა. კატეგორიის სახელი და
Pexels-ის ფოტოს ნომერი (ან მთელი მისამართი):

```bash
node --env-file=.env.local demo-photos.mjs set "კოსტიუმები" 9428563
```

ის თავად შეინახავს არჩევანს `demo-photos.json`-ში, ჩამოტვირთავს, Cloudinary-ში
ატვირთავს და ბაზაში ჩაწერს.

ოცივე ერთდროულად:

```bash
node --env-file=.env.local demo-photos.mjs fetch ./tmp-photos
node --env-file=.env.local demo-photos.mjs apply ./tmp-photos
```

`fetch` Pexels-იდან ჩამოტვირთავს (საჭიროა `PEXELS_API_KEY` `.env.local`-ში) და
`sheet.jpg` საკონტროლო ფურცელს დახატავს, სადაც ერთი შეხედვით ჩანს, რომელი
ფოტო არ ჯდება. `apply` Cloudinary-ში ტვირთავს და ბაზაში აბამს.

კონკრეტული ფოტოს ასარჩევად კოდში შესვლა არ არის საჭირო: `demo-photos.json`-ში
კატეგორიის გვერდით ჩასვი Pexels-ის ფოტოს მისამართი და სწორედ ის ჩამოიტვირთება.
ცარიელი ველი ნიშნავს „იპოვე თავად". სკრიპტი ბეჭდავს, რომელი ფოტო აიღო
`[ხელით]` და რომელი `[ძებნით]`.

მესამე არგუმენტი ერთ კატეგორიას გამოყოფს, რომ ერთი ფოტოს შესაცვლელად
ოცივე ხელახლა არ ჩამოიტვირთოს:

```bash
node --env-file=.env.local demo-photos.mjs fetch ./tmp-photos "სახლის ფეხსაცმელი"
node --env-file=.env.local demo-photos.mjs apply ./tmp-photos "სახლის ფეხსაცმელი"
```

**ეს ფოტოები ყალბ პროდუქტებზეა და მხოლოდ დემონსტრაციისთვისაა.** ნამდვილ
გაშვებამდე `node seed-catalog.mjs clean` მათაც შლის, თორემ მაღაზია
არარსებულ ნივთს ჰპირდება.

## შემოწმება

```bash
npm run build   # მთელ პროექტს ამოწმებს ტიპებზე
npm run lint
```

შეკვეთის ნაკადი რეალურ API-ზე, 41 მტკიცება. `npm run dev` ცალკე ტერმინალში
უნდა მუშაობდეს:

```bash
node --env-file=.env.local e2e-orders.mjs
```

სკრიპტი ნამდვილ ბაზაში წერს, ამიტომ ყველა ჩანაწერს `[e2e]` პრეფიქსი აქვს.
გასუფთავება ამ პრეფიქსს ეყრდნობა და არა მეხსიერებაში სიას: ის გაშვების
დასაწყისშიც მუშაობს, ანუ შეწყვეტილი გაშვების ნარჩენს შემდეგი ალაგებს.
ხელით:

```bash
node --env-file=.env.local e2e-orders.mjs clean
```

პროექტის წესები, დიზაინ-სისტემა და არქიტექტურული შეზღუდვები აღწერილია
[AGENTS.md](AGENTS.md)-ში. კოდის დაწერამდე ის უნდა წაიკითხო.
