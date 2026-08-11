/**
 * დროებითი სკრიპტი: სატესტო პროდუქტებისთვის სადემონსტრაციო ფოტოები.
 *
 * წყარო: Pexels. ლიცენზია კომერციულ გამოყენებას უშვებს და მითითებას არ
 * ითხოვს. ფოტოები ყალბ პროდუქტებზე ჯდება და მხოლოდ დემონსტრაციისთვისაა.
 * ნამდვილ გაშვებამდე: node seed-catalog.mjs clean
 *
 * ბრძანებები:
 *   node demo-photos.mjs fetch <საქაღალდე>   ჩამოტვირთვა და საკონტროლო ფურცელი
 *   node demo-photos.mjs apply <საქაღალდე>   Cloudinary-ში ატვირთვა და ბაზაში ჩაწერა
 *   node demo-photos.mjs services            სერვისების კატეგორიების ფოტოები
 *
 * `services` სამივე ნაბიჯს ერთად აკეთებს და შედეგს `seed-photos.json`-ში
 * წერს: სერვისს ფოტო კატეგორიიდან მოსდევს და არა ცალკე თითოეულს.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const command = process.argv[2];

/* `set` ერთ ბრძანებაში აკეთებს სამივე საქმეს: ჩანაწერს ფაილში, ჩამოტვირთვას
   და ბაზაში ჩაწერას. სამი ნაბიჯი (ფაილის რედაქტირება, fetch, apply) ერთი
   ფოტოს შესაცვლელად ზედმეტად ბევრი იყო და ადვილი იყო შუაში გაჩერება. */
/* ყველა ბრძანება ერთსა და იმავე საქაღალდეს იყენებს.
   ადრე `set` ./tmp-photos-ში წერდა, ხოლო ხელით გაშვებული `apply` სხვა
   საქაღალდიდან იკითხავდა. ორი საქაღალდე ორ სიას ნიშნავდა და `apply`-მ
   ერთხელ უკვე გადააწერა ხელით არჩეულ ფოტოებს ძველი პარტია. */
const DEFAULT_DIR = "./tmp-photos";
const isSet = command === "set";
// `||` და არა `??`: ცარიელი არგუმენტიც ნაგულისხმევზე უნდა გადავიდეს
const dir = isSet ? DEFAULT_DIR : process.argv[3] || DEFAULT_DIR;
const only = isSet ? process.argv[3] : process.argv[4];
const setValue = process.argv[4];

if (!command || (isSet && (!only || !setValue))) {
  console.error(
    "გამოყენება:\n" +
      '  node demo-photos.mjs set "<კატეგორია>" <ბმული ან ნომერი>\n' +
      "  node demo-photos.mjs fetch [საქაღალდე] [კატეგორია]\n" +
      "  node demo-photos.mjs apply [საქაღალდე] [კატეგორია]"
  );
  process.exit(1);
}

/* მესამე არგუმენტი ერთ კატეგორიას გამოყოფს.
   ერთი ფოტოს შესაცვლელად ოცივეს ხელახლა ჩამოტვირთვა და ხელახლა ატვირთვა
   ზედმეტი ლოდინი და ზედმეტი ტრაფიკია. */
const matchesOnly = (category) => !only || category === only;

/* ქვე-კატეგორია და საძიებო სიტყვა.
   საძიებოები პროდუქტისკენაა მიმართული და არა განწყობისკენ: „flat lay"
   და საგნის სახელი უფრო ხშირად აბრუნებს ნივთს და არა პორტრეტს. */
const QUERIES = [
  ["ზედა ტანსაცმელი", "kids clothes flat lay"],
  ["სპორტული", "kids sneakers"],
  ["ჩანთები და პენალები", "school backpack"],
  ["ხატვა და ხელსაქმე", "crayons art supplies"],
  ["შესანახი და ორგანაიზერები", "nursery storage basket"],
  ["სახლის ფეხსაცმელი", "slippers"],
  ["კაბები და ქვედაბოლოები", "childrens clothing rack"],
  ["საცვლები და პიჟამო", "kids pajamas"],
  ["ავტომობილის სავარძლები", "baby car seat"],
  ["სამაგიდო თამაშები და პაზლები", "board game pieces"],
  ["ჰიგიენა", "baby toiletries"],
  ["ჩვილის ფეხსაცმელი", "baby shoes"],
  ["ზამთრის", "kids winter boots"],
  ["შარვლები და კომბინიზონები", "kids jeans denim"],
  ["კოსტიუმები", "kids costume"],
  ["აბაზანა", "baby bath toys"],
  ["საფენები", "diapers"],
  ["საწოლები და ლოგინი", "baby crib nursery"],
  ["წიგნები და რვეულები", "stack of children books"],
  ["თოჯინები და ფიგურები", "plush toy bear"],
];

/* სერვისების კატეგორიები.

   ცალკე სიაა და პროდუქტების `QUERIES`-ში არ ერევა, ორი მიზეზით. პირველი:
   შედეგი სხვაგან ინახება, პროდუქტის ფოტო კონკრეტულ პროდუქტზე იწერება,
   სერვისის ფოტო კი კატეგორიის რუკაში. მეორე: საძიებო სიტყვა აქ საგანს
   კი არა, მოქმედებას ეძებს, ანუ პორტრეტი აქ სწორი შედეგია და არა შეცდომა.

   თითო კატეგორიაზე თითო ფოტოა და არა თითო სერვისზე: ჩვენი სერვისები
   დემო მონაცემია და უნიკალური კადრის ძებნა ვიზუალურად არაფერს მატებს. */
const SERVICE_QUERIES = [
  ["საბავშვო თმის შეჭრა", "child getting haircut salon"],
  ["ფოტოსესია", "baby photo session studio"],
  ["რეპეტიტორი", "child studying with teacher"],
  ["მუსიკა და ცეკვა", "children dance class"],
  ["სათამაშო ცენტრები", "indoor playground kids"],
];

/** კატეგორიის სახელი → Cloudinary-ს public ID. იგივე ფაილს კითხულობს seed-catalog. */
const SEED_PHOTO_FILE = "seed-photos.json";

const PEXELS_KEY = process.env.PEXELS_API_KEY;

/**
 * ხელით არჩეული ფოტოები.
 *
 * `demo-photos.json`-ში კატეგორიის გვერდით Pexels-ის ბმული რომ ჩაწერო,
 * ავტომატური ძებნის ნაცვლად ზუსტად ის ფოტო ჩამოიტვირთება. ცარიელი ველი
 * ნიშნავს „იპოვე თავად".
 *
 * ასე ფოტოს შესაცვლელად კოდში შესვლა არ არის საჭირო: pexels.com-ზე ეძებ,
 * მისამართს აკოპირებ და ფაილში სვამ.
 */
async function loadOverrides() {
  try {
    const raw = await readFile(
      path.join(process.cwd(), "demo-photos.json"),
      "utf8"
    );
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/** Pexels-ის მისამართის ბოლოში პროდუქტის ნომერი დგას: .../photo/slug-123456/ */
function photoIdFrom(value) {
  const match = String(value).match(/(\d+)\/?\s*$/);
  return match ? match[1] : null;
}

async function photoById(id) {
  const res = await fetch(`https://api.pexels.com/v1/photos/${id}`, {
    headers: { Authorization: PEXELS_KEY },
  });
  if (!res.ok) return null;
  return res.json();
}

/* ---------------------------------------------------------------- fetch */

async function fetchAll() {
  if (!PEXELS_KEY) throw new Error("PEXELS_API_KEY არ არის .env.local-ში");
  await mkdir(dir, { recursive: true });

  /** რომელი კანდიდატი ავიღოთ: { "0": 2 } ნიშნავს პირველ კატეგორიაზე მესამეს */
  const pick = JSON.parse(process.env.PICK ?? "{}");
  const overrides = await loadOverrides();
  const manifest = [];

  for (let i = 0; i < QUERIES.length; i += 1) {
    const [category, query] = QUERIES[i];
    if (!matchesOnly(category)) continue;
    const want = pick[String(i)] ?? 0;
    const chosen = overrides[category];

    let photo = null;
    let how = "ძებნით";

    if (chosen && String(chosen).trim()) {
      const id = photoIdFrom(chosen);
      photo = id ? await photoById(id) : null;
      how = photo ? "ხელით" : "ბმული ვერ წაიკითხა, ძებნით";
    }

    if (!photo) {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}` +
          `&per_page=${want + 1}&size=medium`,
        { headers: { Authorization: PEXELS_KEY } }
      );
      const json = await res.json();
      photo = (json.photos ?? [])[want] ?? null;
    }

    if (!photo) {
      console.log(`${i}  ვერ მოიძებნა: ${category}`);
      continue;
    }

    const img = await fetch(photo.src.large2x);
    const buf = Buffer.from(await img.arrayBuffer());
    const file = path.join(dir, `${String(i).padStart(2, "0")}.jpg`);

    /* კვადრატში ვჭრით აქვე და არა Cloudinary-ში: საკონტროლო ფურცელზე
       ზუსტად ის უნდა ვნახო, რაც ბარათზე გამოჩნდება, და არა სრული კადრი,
       რომლის ნახევარიც მოიჭრება. */
    await sharp(buf)
      .resize(1200, 1200, { fit: "cover", position: "attention" })
      .jpeg({ quality: 86 })
      .toFile(file);

    manifest.push({
      index: i,
      category,
      query,
      variant: want,
      file,
      alt: photo.alt,
      photographer: photo.photographer,
      source: photo.url,
    });
    console.log(
      `${String(i).padStart(2, " ")}  ${category}  [${how}]  <-  ${(
        photo.alt ?? ""
      ).slice(0, 40)}`
    );
  }

  /* ერთ კატეგორიაზე გაშვებისას დანარჩენები ძველ სიაში რჩება და არ იშლება,
     თორემ შემდეგი `apply` მხოლოდ ერთს დადებდა და დანარჩენებს დაკარგავდა. */
  const manifestPath = path.join(dir, "manifest.json");
  let merged = manifest;
  if (only) {
    let previous = [];
    try {
      previous = JSON.parse(await readFile(manifestPath, "utf8"));
    } catch {
      /* პირველი გაშვებაა, ძველი სია არ არსებობს */
    }
    const fresh = new Map(manifest.map((item) => [item.category, item]));
    merged = previous.map((item) => fresh.get(item.category) ?? item);
    for (const item of manifest) {
      if (!merged.some((x) => x.category === item.category)) merged.push(item);
    }
    merged.sort((a, b) => a.index - b.index);
  }

  await writeFile(manifestPath, JSON.stringify(merged, null, 2));
  // ფურცელზე ყოველთვის ყველა ფოტოა, რომ შედარება შესაძლებელი იყოს
  await sheet(merged);
}

/** საკონტროლო ფურცელი: ყველა ფოტო ერთ სურათზე, რომ თვალით შევამოწმო */
async function sheet(manifest) {
  const CELL = 240;
  const COLS = 5;
  const rows = Math.ceil(manifest.length / COLS);
  const cells = await Promise.all(
    manifest.map(async (item, n) => ({
      input: await sharp(item.file)
        .resize(CELL, CELL, { fit: "cover" })
        .jpeg({ quality: 80 })
        .toBuffer(),
      left: (n % COLS) * CELL,
      top: Math.floor(n / COLS) * CELL,
    }))
  );
  await sharp({
    create: {
      width: COLS * CELL,
      height: rows * CELL,
      channels: 3,
      background: "#ffffff",
    },
  })
    .composite(cells)
    .jpeg({ quality: 82 })
    .toFile(path.join(dir, "sheet.jpg"));
  console.log(`\nსაკონტროლო ფურცელი: ${path.join(dir, "sheet.jpg")}`);
}

/* ---------------------------------------------------------------- apply */

function cloudinaryConfig() {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !key || !secret) throw new Error("Cloudinary-ის ცვლადები აკლია");
  return { cloud, key, secret };
}

/** ხელმოწერა: პარამეტრები ანბანურად, სეკრეტი ბოლოში, sha1 */
function sign(params, secret) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(base + secret).digest("hex");
}

/** Cloudinary-ს ხელმოწერილი ატვირთვა */
async function uploadToCloudinary(file, publicId) {
  const { cloud, key, secret } = cloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "all4kids/demo";
  const params = { folder, public_id: publicId, timestamp };

  const form = new FormData();
  form.append("file", new Blob([await readFile(file)]), path.basename(file));
  form.append("api_key", key);
  form.append("timestamp", String(timestamp));
  form.append("public_id", publicId);
  form.append("folder", folder);
  form.append("signature", sign(params, secret));

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
    { method: "POST", body: form }
  );
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? `HTTP ${res.status}`);
  return json.public_id;
}

/** ძველი ასლის წაშლა, რომ Cloudinary-ში ნაგავი არ დაგროვდეს */
async function destroyOnCloudinary(publicId) {
  if (!publicId?.startsWith("all4kids/demo/")) return;
  const { cloud, key, secret } = cloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);

  const form = new FormData();
  form.append("public_id", publicId);
  form.append("api_key", key);
  form.append("timestamp", String(timestamp));
  form.append("signature", sign({ public_id: publicId, timestamp }, secret));

  await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/destroy`, {
    method: "POST",
    body: form,
  });
}

async function applyAll() {
  const manifest = JSON.parse(
    await readFile(path.join(dir, "manifest.json"), "utf8")
  );

  const app = initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
  const db = getFirestore(app);

  /* მხოლოდ სატესტო პროდუქტებს ვეხებით. ნამდვილ პროდუქტს ფოტოს არ ვცვლით:
     ვენდორის ატვირთულის გადაწერა მონაცემის დაკარგვა იქნებოდა. */
  const snap = await db.collection("products").get();
  const cats = await db.collection("categories").get();
  const catName = new Map(cats.docs.map((d) => [d.id, d.data().name]));

  const byCategory = new Map();
  for (const doc of snap.docs) {
    const p = doc.data();
    if (!p.name.startsWith("სატესტო ნივთი")) continue;
    byCategory.set(catName.get(p.categoryId), doc);
  }

  let done = 0;
  for (const item of manifest) {
    if (!matchesOnly(item.category)) continue;
    const doc = byCategory.get(item.category);
    if (!doc) {
      console.log(`გამოტოვდა, პროდუქტი ვერ მოიძებნა: ${item.category}`);
      continue;
    }
    /* მისამართში დროის ნიშანი აუცილებელია.
       ერთი და იმავე public_id-ით ატვირთვისას მისამართი უცვლელი რჩება,
       ბრაუზერი და Next-ის სურათების ქეში კი მისამართით ინახავს. შედეგად
       ბაზაში ახალი ფოტო იდო, ეკრანზე კი ძველი ჩანდა და გამოსწორება
       შეუძლებელი ჩანდა. ახალი მისამართი ყველა ქეშს გვერდს უვლის. */
    const previous = doc.data().images?.[0];
    const publicId = await uploadToCloudinary(
      item.file,
      `demo-${doc.id}-${Date.now().toString(36)}`
    );
    await doc.ref.update({ images: [publicId], updatedAt: Date.now() });
    // ძველი ასლი აღარავის სჭირდება
    if (previous && previous !== publicId) await destroyOnCloudinary(previous);
    console.log(`${item.category}  ->  ${publicId}`);
    done += 1;
  }
  console.log(`\nდამუშავდა ${done} პროდუქტი`);
  process.exit(0);
}

/* ---------------------------------------------------------------- services */

/**
 * სერვისების კატეგორიების ფოტოები.
 *
 * ერთი ბრძანება აკეთებს სამივე ნაბიჯს: ჩამოტვირთვას, Cloudinary-ში ატვირთვას
 * და `seed-photos.json`-ში ჩაწერას. პროდუქტების გზისგან განსხვავებით აქ
 * შუალედური ნაბიჯი არ არის საჭირო: ფოტო კონკრეტულ დოკუმენტზე კი არ იწერება,
 * არამედ რუკაში, საიდანაც `seed-catalog.mjs services` მას თავად აიღებს.
 *
 * რუკა `clean`-ს გადაურჩება, ანუ სერვისების ხელახლა თესვა ფოტოებს არ კარგავს
 * და Pexels-ს მეორედ არ ვაწუხებთ.
 */
async function fetchServicePhotos() {
  if (!PEXELS_KEY) throw new Error("PEXELS_API_KEY არ არის .env.local-ში");
  await mkdir(dir, { recursive: true });

  const previous = await loadSeedPhotos();
  const map = { ...previous };
  let done = 0;

  for (const [category, query] of SERVICE_QUERIES) {
    if (!matchesOnly(category)) continue;

    const res = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}` +
        "&per_page=1&size=medium",
      { headers: { Authorization: PEXELS_KEY } }
    );
    const json = await res.json();
    const photo = (json.photos ?? [])[0];
    if (!photo) {
      console.log(`ვერ მოიძებნა: ${category}`);
      continue;
    }

    const img = await fetch(photo.src.large2x);
    const buf = Buffer.from(await img.arrayBuffer());
    const file = path.join(dir, `service-${makeFileName(category)}.jpg`);

    /* კვადრატში აქვე ვჭრით, პროდუქტების გზის ანალოგიით: ბარათი კვადრატია
       და სრული კადრის ნახევარი მაინც მოიჭრებოდა. */
    await sharp(buf)
      .resize(1200, 1200, { fit: "cover", position: "attention" })
      .jpeg({ quality: 86 })
      .toFile(file);

    const publicId = await uploadToCloudinary(
      file,
      `service-${makeFileName(category)}-${Date.now().toString(36)}`
    );

    /* ძველი ასლი აღარავის სჭირდება. მხოლოდ მაშინ იშლება, თუ ის ჩვენი დემო
       საქაღალდიდანაა: `destroyOnCloudinary` ამას თავად ამოწმებს. */
    if (previous[category] && previous[category] !== publicId) {
      await destroyOnCloudinary(previous[category]);
    }

    map[category] = publicId;
    done += 1;
    console.log(`${category}  ->  ${publicId}  (${(photo.alt ?? "").slice(0, 40)})`);
  }

  await writeFile(
    path.join(process.cwd(), SEED_PHOTO_FILE),
    `${JSON.stringify(map, null, 2)}\n`
  );
  console.log(
    `\nდამუშავდა ${done} კატეგორია. ` +
      "სერვისებზე დასადებად: node seed-catalog.mjs services"
  );
  process.exit(0);
}

async function loadSeedPhotos() {
  try {
    const raw = await readFile(
      path.join(process.cwd(), SEED_PHOTO_FILE),
      "utf8"
    );
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/** ქართული სახელი ლათინურ ფაილის სახელად. მხოლოდ ფაილისა და public ID-სთვის */
function makeFileName(name) {
  return createHash("sha1").update(name).digest("hex").slice(0, 10);
}

/** ჩანაწერის შენახვა demo-photos.json-ში, კატეგორიების რიგის შენარჩუნებით */
async function saveChoice(category, value) {
  const file = path.join(process.cwd(), "demo-photos.json");
  const json = JSON.parse(await readFile(file, "utf8"));
  if (!(category in json)) {
    const known = Object.keys(json).filter((key) => !key.startsWith("_"));
    throw new Error(
      `„${category}" ასეთი კატეგორია არ არსებობს. არსებულები:\n  ` +
        known.join("\n  ")
    );
  }
  json[category] = value;
  await writeFile(file, JSON.stringify(json, null, 2) + "\n");
}

if (isSet) {
  await saveChoice(only, setValue);
  console.log(`შენახულია demo-photos.json-ში: ${only}\n`);
  await fetchAll();
  console.log("");
  await applyAll();
} else if (command === "fetch") await fetchAll();
else if (command === "apply") await applyAll();
else if (command === "services") await fetchServicePhotos();
else {
  console.error("უცნობი ბრძანება");
  process.exit(1);
}
