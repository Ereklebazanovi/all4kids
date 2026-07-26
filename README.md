# all4kids.ge

ქართული მრავალვენდორიანი მარკეტპლეისი საბავშვო პროდუქტებისა და სერვისებისთვის.

Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind v4 · Firebase (Auth,
Firestore, Admin SDK) · Cloudinary · Zustand

## გაშვება

```bash
npm install
npm run dev
```

**საჭიროა Node 22.12 ან უფრო ახალი.** `firebase-admin`-ის ჯაჭვში `jwks-rsa`
`require('jose')`-ს იძახებს, `jose` კი მხოლოდ ESM-ია, და ასეთი require
მხოლოდ Node 22.12-იდან მუშაობს. ძველ ვერსიაზე ყველა სერვერული გვერდი
ჩავარდება `ERR_REQUIRE_ESM`-ით. ვერსია `package.json`-ის `engines`-შია
ჩაწერილი, რომ ჰოსტინგმა სწორად აირჩიოს.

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

## სამუშაო სკრიპტი

```bash
node seed-catalog.mjs backfill   # ფილტრაციის ველების შევსება ძველ პროდუქტებში
node seed-catalog.mjs seed       # სატესტო პროდუქტები
node seed-catalog.mjs clean      # მათი წაშლა
```

## შემოწმება

```bash
npm run build   # მთელ პროექტს ამოწმებს ტიპებზე
npm run lint
```

პროექტის წესები, დიზაინ-სისტემა და არქიტექტურული შეზღუდვები აღწერილია
[AGENTS.md](AGENTS.md)-ში. კოდის დაწერამდე ის უნდა წაიკითხო.
