/* ==========================================================================
   Service worker.

   რას აკეთებს: აძლევს საიტს უფლებას, დაინსტალირდეს ეკრანზე, და ქსელის
   გათიშვისას აჩვენებს ადამიანურ გვერდს „No internet"-ის ნაცვლად.

   რას **არ** აკეთებს და რატომ: არ ქეშავს არც ერთ გვერდს და არც ერთ
   პასუხს API-დან. ეს მარკეტპლეისია, ანუ ქეშირებული გვერდი ნიშნავს ძველ
   ფასს, ამოწურულ მარაგს და უცხო ადამიანის ნანახ კალათას საერთო
   ტელეფონზე. ხელშეკრულებაში დაპირებულია ეკრანზე ინსტალაცია და არა
   ოფლაინ-კატალოგი, ხოლო ოფლაინ-კატალოგის თვითნებური დამატება იმ ჯიშის
   შეცდომაა, რომელსაც მომხმარებელი ჯერ ვერ ხედავს და მერე ვეღარ ხსნის.

   ქეშში ხვდება ზუსტად ორი რამ:

   1. ოფლაინ გვერდი. ის თავად უნდა იდოს ქეშში, თორემ სწორედ მაშინ ვერ
      ჩაიტვირთება, როცა საჭიროა.
   2. `/_next/static/*`. ამ ფაილების სახელში შიგთავსის ჰეში წერია, ანუ
      იგივე მისამართი ყოველთვის იგივე ფაილია. ძველი პასუხის გაცემა
      შეუძლებელია: ცვლილებისას მისამართიც იცვლება.
   ========================================================================== */

/**
 * ქეშის სახელი ვერსიით.
 *
 * ვერსიის შეცვლა ძველ ქეშს მთლიანად შლის. ეს ერთადერთი გზაა, რომ
 * ოფლაინ გვერდის ძველი ვერსია სამუდამოდ არ ჩარჩეს ტელეფონში.
 */
const CACHE = "all4kids-v1";

/** რა უნდა იდოს ქეშში ინსტალაციისთანავე */
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      /* `reload` განზრახ: ინსტალაციისას ბრაუზერის საკუთარი ქეში უნდა
         გვერდზე დაიტოვოს, თორემ ოფლაინ გვერდის ძველი ასლი ჩაიწერება. */
      await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
    })()
  );
  /* ახალი worker ლოდინის გარეშე იკავებს ადგილს. ლოდინი ნიშნავს, რომ
     შესწორება მხოლოდ მაშინ მოქმედებს, როცა მომხმარებელი ყველა ჩანართს
     დახურავს, ანუ პრაქტიკულად არასდროს. */
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name !== CACHE).map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

/* ==========================================================================
   ტელეფონის შეტყობინებები.

   worker აქ იმიტომ არის საჭირო, რომ შეტყობინება მაშინაც უნდა მივიდეს,
   როცა საიტი გახსნილი არ არის. ეს არის ერთადერთი კოდი, რომელიც ბრაუზერს
   დახურული ჩანართის შემთხვევაშიც გაუშვია.

   ტექსტი სერვერზე იწერება და აქ მხოლოდ იხატება: ერთი მოვლენა ერთსა და
   იმავეს უნდა ამბობდეს ზარშიც, ფოსტაშიც და ეკრანზეც.
   ========================================================================== */

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    return;
  }
  if (!payload?.title) return;

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body ?? "",
      icon: "/icons/192",
      badge: "/icons/192",
      /* ერთი ტიპის შეტყობინება ერთმანეთს ანაცვლებს: სამი „ახალი შეკვეთა"
         ერთმანეთის ქვეშ ეკრანს ავსებს, სია კი პანელში ისედაც არის. */
      tag: payload.tag ?? "all4kids",
      data: { href: payload.href ?? "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data?.href ?? "/";

  /* უკვე გახსნილი ფანჯარა ჯობია ახალს: ვენდორს პანელი ხშირად ისედაც
     უდგას, და ყოველი შეტყობინება ახალ ჩანართს რომ ხსნიდეს, ისინი
     დღის ბოლოს ათობით იქნებოდა. */
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if ("navigate" in client) await client.navigate(href);
        return;
      }
      await self.clients.openWindow(href);
    })()
  );
});

/** ქეშირებადია მხოლოდ ჰეშიანი სტატიკა ჩვენივე დომენიდან */
function isImmutableAsset(url) {
  return url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  /* მხოლოდ GET. POST ნიშნავს შეკვეთას, გადახდას ან შენახვას, და მისი
     ხელახლა გაშვება ქეშიდან ორმაგ ჩაწერას ნიშნავდა. */
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  /* სხვისი დომენი ხელუხლებელია: Firebase, Cloudinary და Google-ის
     შრიფტები საკუთარ წესებს მიჰყვებიან და მათში ჩარევა ავტორიზაციას
     ტეხს. */
  if (url.origin !== self.location.origin) return;

  // API არასდროს. პასუხი პირად მონაცემებს შეიცავს და წამში ძველდება
  if (url.pathname.startsWith("/api/")) return;

  if (isImmutableAsset(url)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }
        return response;
      })()
    );
    return;
  }

  /* გვერდები: მხოლოდ ქსელიდან. ჩავარდნისას ოფლაინ გვერდი, და მხოლოდ
     ნავიგაციაზე: სურათის ან სტილის ნაცვლად HTML-ის დაბრუნება გვერდს
     უფრო მეტად ტეხს, ვიდრე ჩავარდნილი მოთხოვნა. */
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          /* ჯერ გადამისამართება და მხოლოდ შემდეგ ქეშიდან გაცემა.

             პირდაპირ ჩანაცვლება (ოფლაინ გვერდის HTML `/products`-ის
             მისამართზე) ერთი შეხედვით მუშაობდა, სინამდვილეში კი გვერდს
             ტეხდა: React-ს ჩაბარებული დოკუმენტი `/offline`-ისაა,
             მისამართი კი `/products`, ჰიდრატაცია შეუსაბამობაზე ვარდება
             და მომხმარებელი ოფლაინ გვერდის ნაცვლად „შეცდომას" ხედავს.
             ეს მხოლოდ ბრაუზერში გამოჩნდა.

             გადამისამართების შემდეგ ბრაუზერი `/offline`-ს ითხოვს, ეს
             პირობა კი მარყუჟს კეტავს: იმ ერთადერთ მისამართზე, რომელიც
             ქეშშია, პასუხი პირდაპირ ქეშიდან გაიცემა. */
          if (url.pathname === OFFLINE_URL) {
            const cached = await caches.match(OFFLINE_URL);
            return (
              cached ??
              new Response("ინტერნეტთან კავშირი არ არის", {
                status: 503,
                headers: { "Content-Type": "text/plain; charset=utf-8" },
              })
            );
          }
          /* თავდაპირველი მისამართი querystring-ში მიჰყვება: თორემ
             კავშირის დაბრუნების შემდეგაც „ხელახლა ცდა" /offline-ზევე
             დარჩება სამუდამოდ, რადგან reload მხოლოდ /offline-ს თავად
             ითხოვს და არასდროს იმ გვერდს, საიდანაც მომხმარებელი მოხვდა
             აქ. */
          const from = encodeURIComponent(url.pathname + url.search);
          return Response.redirect(`${OFFLINE_URL}?from=${from}`, 302);
        }
      })()
    );
  }
});
