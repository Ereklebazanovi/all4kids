/* ==========================================================================
   ბლოგის HTML-ის ფილტრის შემოწმება.

   ეს ერთადერთი ადგილია პროექტში, სადაც ბაზიდან წაკითხული სტრიქონი მარკირებად
   იქცევა, ანუ `src/lib/html-sanitize.mjs` უსაფრთხოებაზე პასუხისმგებელი კოდია.
   ასეთი კოდი ისე უნდა შემოწმდეს, როგორც ნამდვილად მუშაობს: ეს სკრიპტი იმავე
   ფაილს იმპორტავს, რომელსაც აპლიკაცია, და არა მის ასლს.

   ვექტორები ხელით არაა მოგონილი: ისინი OWASP-ის XSS Filter Evasion Cheat
   Sheet-იდან და `cure53`-ის `DOMPurify`-ის ტესტების ნაკრებიდანაა აღებული,
   ანუ სწორედ იმ სიიდან, რომლითაც ნამდვილი ფილტრები მოწმდება.

   არც ერთი გარე დამოკიდებულება, არც სერვერი, არც ბრაუზერი. სუფთა ფუნქციაა.

   გაშვება: node blog-sanitize-check.mjs
   ========================================================================== */

import {
  htmlToText,
  readingMinutes,
  sanitizeHtml,
  MAX_HTML_LENGTH,
} from "./src/lib/html-sanitize.mjs";

const CLOUD = "demo-cloud";

let passed = 0;
const failures = [];

function check(label, actual, expected) {
  if (actual === expected) {
    passed++;
    return;
  }
  failures.push(`${label}\n    მოსალოდნელი: ${expected}\n    მივიღეთ:     ${actual}`);
}

/** ფილტრის შემდეგ ტექსტში სახიფათო ნაშთი არ უნდა დარჩეს */
function checkClean(label, input) {
  const out = sanitizeHtml(input, CLOUD);
  const lower = out.toLowerCase();
  const bad = [
    "<script",
    "javascript:",
    "onerror",
    "onload",
    "onclick",
    "onmouseover",
    "<iframe",
    "<svg",
    "<object",
    "<embed",
    "<style",
    "srcdoc",
    "formaction",
  ].filter((needle) => lower.includes(needle));

  if (bad.length === 0) {
    passed++;
    return;
  }
  failures.push(`${label}\n    დარჩა: ${bad.join(", ")}\n    გამონატანი: ${out}`);
}

/* ---------- 1. ნებადართული მარკირება ხელუხლებელი რჩება ---------- */

check(
  "აბზაცი უცვლელი",
  sanitizeHtml("<p>გამარჯობა</p>", CLOUD),
  "<p>გამარჯობა</p>"
);
check(
  "სათაურები და ტექსტის სტილი",
  sanitizeHtml("<h2>ს</h2><h3>ს</h3><p><strong>მ</strong><em>დ</em><s>წ</s></p>", CLOUD),
  "<h2>ს</h2><h3>ს</h3><p><strong>მ</strong><em>დ</em><s>წ</s></p>"
);
check(
  "სიები",
  sanitizeHtml("<ul><li>ა</li></ul><ol start=\"3\"><li>ბ</li></ol>", CLOUD),
  '<ul><li>ა</li></ul><ol start="3"><li>ბ</li></ol>'
);
check(
  "ციტატა, კოდი და ხაზი",
  sanitizeHtml("<blockquote><p>ც</p></blockquote><pre><code>k</code></pre><hr>", CLOUD),
  "<blockquote><p>ც</p></blockquote><pre><code>k</code></pre><hr />"
);
check("ხაზის გაწყვეტა", sanitizeHtml("<p>ა<br>ბ</p>", CLOUD), "<p>ა<br />ბ</p>");

/* ---------- 2. h1 არ გაივლის: სტატიის სათაური გვერდის h1-ია ---------- */

check(
  "h1 ჩამოცილდა, ტექსტი დარჩა",
  sanitizeHtml("<h1>სათაური</h1>", CLOUD),
  "სათაური"
);

/* ---------- 3. აკრძალული ჩარჩო ცილდება, ტექსტი რჩება ---------- */

check(
  "span და div ცილდება, ტექსტი რჩება",
  sanitizeHtml('<div class="x"><span style="color:red">ტექსტი</span></div>', CLOUD),
  "ტექსტი"
);
check(
  "font და center ცილდება",
  sanitizeHtml("<center><font size=7>ა</font></center>", CLOUD),
  "ა"
);
check(
  "ატრიბუტები ნებადართულ ტეგზეც ცილდება",
  sanitizeHtml('<p class="ext" style="color:red" onclick="x()">ა</p>', CLOUD),
  "<p>ა</p>"
);
check(
  "ცხრილი ცილდება, შიგთავსი რჩება",
  sanitizeHtml("<table><tr><td>ა</td></tr></table>", CLOUD),
  "ა"
);

/* ---------- 4. script და მისი მსგავსები შიგთავსთან ერთად ქრება ---------- */

check(
  "script შიგთავსთან ერთად",
  sanitizeHtml("<p>ა</p><script>alert(1)</script><p>ბ</p>", CLOUD),
  "<p>ა</p><p>ბ</p>"
);
check(
  "style შიგთავსთან ერთად",
  sanitizeHtml("<style>body{display:none}</style><p>ა</p>", CLOUD),
  "<p>ა</p>"
);
check(
  "დაუხურავი script ბოლომდე ჭრის",
  sanitizeHtml("<p>ა</p><script>alert(1)", CLOUD),
  "<p>ა</p>"
);
check(
  "noscript და template",
  sanitizeHtml("<noscript><p>ა</p></noscript><template><p>ბ</p></template><p>გ</p>", CLOUD),
  "<p>გ</p>"
);

/* ---------- 5. ბმულის სქემა ---------- */

check(
  "გარე ბმულს target და rel ემატება",
  sanitizeHtml('<a href="https://example.com">ბ</a>', CLOUD),
  '<a href="https://example.com" target="_blank" rel="noopener nofollow">ბ</a>'
);
check(
  "შიდა ბმული იმავე ფანჯარაში რჩება",
  sanitizeHtml('<a href="/products">ბ</a>', CLOUD),
  '<a href="/products">ბ</a>'
);
check(
  "ღუზა უცვლელია",
  sanitizeHtml('<a href="#shefasebebi">ბ</a>', CLOUD),
  '<a href="#shefasebebi">ბ</a>'
);
check("mailto ნებადართულია", sanitizeHtml('<a href="mailto:a@b.ge">ფ</a>', CLOUD), '<a href="mailto:a@b.ge">ფ</a>');
check("tel ნებადართულია", sanitizeHtml('<a href="tel:+995322000000">ტ</a>', CLOUD), '<a href="tel:+995322000000">ტ</a>');

check(
  "javascript: ბმული მთლიანად ცილდება",
  sanitizeHtml('<a href="javascript:alert(1)">დააჭირე</a>', CLOUD),
  "დააჭირე"
);
check(
  "data: ბმული ცილდება",
  sanitizeHtml('<a href="data:text/html,<script>alert(1)</script>">ბ</a>', CLOUD),
  "ბ"
);
check(
  "სქემის გარეშე ორმაგი დახრილი ხაზი გარე მისამართია და ცილდება",
  sanitizeHtml('<a href="//evil.example">ბ</a>', CLOUD),
  "ბ"
);
check(
  "ბმული ატრიბუტების გარეშე ცილდება",
  sanitizeHtml("<a>ტექსტი</a>", CLOUD),
  "ტექსტი"
);

/* ---------- 6. სურათი მხოლოდ ჩვენი Cloudinary-იდან ---------- */

check(
  "ჩვენი Cloudinary გაივლის",
  sanitizeHtml(
    `<img src="https://res.cloudinary.com/${CLOUD}/image/upload/w_1200/a4k/x.jpg" alt="ა">`,
    CLOUD
  ),
  `<img src="https://res.cloudinary.com/${CLOUD}/image/upload/w_1200/a4k/x.jpg" alt="ა" />`
);
check(
  "სხვისი ჰოსტი არ გაივლის",
  sanitizeHtml('<img src="https://evil.example/x.jpg" alt="ა">', CLOUD),
  ""
);
check(
  "სხვისი Cloudinary ანგარიში არ გაივლის",
  sanitizeHtml('<img src="https://res.cloudinary.com/other/image/upload/x.jpg">', CLOUD),
  ""
);
check(
  "ანგარიშის სახელის გარეშე სურათი არ გაივლის",
  sanitizeHtml(`<img src="https://res.cloudinary.com/${CLOUD}/image/upload/x.jpg">`, ""),
  ""
);

/* ---------- 7. OWASP-ის და DOMPurify-ის ვექტორები ---------- */

const vectors = [
  '<img src=x onerror=alert(1)>',
  '<img src="x" onerror="alert(1)">',
  '<IMG SRC=javascript:alert(1)>',
  '<IMG SRC=JaVaScRiPt:alert(1)>',
  '<img src=`javascript:alert(1)`>',
  '<a href="jav&#x09;ascript:alert(1)">x</a>',
  '<a href="jav&#x0A;ascript:alert(1)">x</a>',
  '<a href="java&#115;cript:alert(1)">x</a>',
  '<a href="javascript&#58;alert(1)">x</a>',
  '<a href="javascript&colon;alert(1)">x</a>',
  '<a href="&#106;avascript:alert(1)">x</a>',
  '<a href="&#0000106avascript:alert(1)">x</a>',
  '<a href=" javascript:alert(1)">x</a>',
  '<a href="java\tscript:alert(1)">x</a>',
  '<svg onload=alert(1)>',
  '<svg><script>alert(1)</script></svg>',
  '<body onload=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<object data="javascript:alert(1)">',
  '<embed src="javascript:alert(1)">',
  '<form><button formaction="javascript:alert(1)">x</button></form>',
  '<input onfocus=alert(1) autofocus>',
  '<video><source onerror=alert(1)>',
  '<audio src=x onerror=alert(1)>',
  '<details open ontoggle=alert(1)>',
  '<marquee onstart=alert(1)>x</marquee>',
  '<style>@import "javascript:alert(1)";</style>',
  '<div style="background:url(javascript:alert(1))">x</div>',
  '<p onmouseover="alert(1)">x</p>',
  '<!--<img src="--><img src=x onerror=alert(1)//">',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '<img src=x:alert(1) onerror=eval(src)>',
  '<script>/*',
  '<scr<script>ipt>alert(1)</script>',
  '<SCRIPT SRC=//evil.example/x.js></SCRIPT>',
  '<img """><script>alert(1)</script>">',
  '<img src=x onerror="&#97;lert(1)">',
];

for (const vector of vectors) {
  checkClean(`ვექტორი: ${vector.slice(0, 60)}`, vector);
}

/* ---------- 8. ტეგების ბალანსი ---------- */

check("დაუხურავი ტეგი იხურება", sanitizeHtml("<p>ა", CLOUD), "<p>ა</p>");
check(
  "არასწორი რიგი სწორად იხურება",
  sanitizeHtml("<em><strong>ა</em></strong>", CLOUD),
  "<em><strong>ა</strong></em>"
);
check("უწყვილო დამხურავი იგნორირდება", sanitizeHtml("</p><p>ა</p>", CLOUD), "<p>ა</p>");
check(
  "დაუმთავრებელი ტეგი არ გამოდის ტექსტად",
  sanitizeHtml('<p>ა</p><img src=x onerror=alert(1)', CLOUD),
  "<p>ა</p>"
);

/* ---------- 9. ტექსტი და ეკრანირება ---------- */

check("ნაკლებობის ნიშანი ტექსტში ეკრანირდება", sanitizeHtml("<p>2 < 3</p>", CLOUD), "<p>2 &lt; 3</p>");
check("არსებული ენტიტეტი ხელუხლებელია", sanitizeHtml("<p>&amp;</p>", CLOUD), "<p>&amp;</p>");
check(
  "ბრჭყალი ატრიბუტში ეკრანირდება",
  sanitizeHtml('<a href="/a?x=1&y=2">ბ</a>', CLOUD),
  '<a href="/a?x=1&amp;y=2">ბ</a>'
);
check("ცარიელი შემონატანი", sanitizeHtml("", CLOUD), "");
check("არასტრიქონი", sanitizeHtml(null, CLOUD), "");
check("undefined", sanitizeHtml(undefined, CLOUD), "");

/* ---------- 10. ჭერი ---------- */

const huge = `<p>${"ა".repeat(MAX_HTML_LENGTH * 2)}</p>`;
const capped = sanitizeHtml(huge, CLOUD);
check(
  "ჭერი მოქმედებს",
  capped.length <= MAX_HTML_LENGTH + 32,
  true
);

/* ---------- 11. დამხმარეები ---------- */

check(
  "htmlToText აბზაცებს არ აწებებს",
  htmlToText("<p>ერთი</p><p>ორი</p>"),
  "ერთი ორი"
);
check("htmlToText ენტიტეტს შლის", htmlToText("<p>ა &amp; ბ</p>"), "ა & ბ");
check("კითხვის დრო მინიმუმ ერთი წუთია", readingMinutes("<p>ერთი სიტყვა</p>"), 1);
check(
  "540 სიტყვა სამი წუთია",
  readingMinutes(`<p>${"სიტყვა ".repeat(540)}</p>`),
  3
);

/* ---------- შედეგი ---------- */

if (failures.length > 0) {
  console.error(`\n❌ ${failures.length} შემოწმება ჩავარდა:\n`);
  for (const failure of failures) console.error(`  ${failure}\n`);
  process.exit(1);
}

console.log(`✅ ${passed} შემოწმება გავლილია (HTML-ის ფილტრი)`);
