"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  MoreVertical,
  Plus,
  Share,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  promptInstall,
  readInAppBrowser,
  readOffer,
  readPlatform,
  readStandalone,
  stable,
  subscribeToDisplayMode,
  subscribeToOffer,
} from "@/components/pwa/install-state";

/* ==========================================================================
   დაყენების ინსტრუქცია მოწყობილობის მიხედვით.

   ერთი ღილაკი ყველასთვის შეუძლებელია, რადგან ბრაუზერები ამ საკითხში
   ერთმანეთს არ ჰგვანან:

   Android Chrome ბრაუზერს თავად შეუძლია ფანჯრის გამოტანა, ანუ იქ
   ნამდვილი ღილაკია.

   iOS Safari ასეთ საშუალებას საერთოდ არ იძლევა: დაყენება მხოლოდ ხელით,
   გაზიარების მენიუდან ხდება. ღილაკის დახატვა იქ ტყუილი იქნებოდა.

   Instagram-ისა და Facebook-ის შიდა ბრაუზერში დაყენება არც ერთი გზით არ
   მუშაობს. სწორედ იქიდან მოდის ქართული ტრაფიკის დიდი ნაწილი, ამიტომ ეს
   შემთხვევა ცალკე და პირველ რიგში მოწმდება.

   ტექსტი მოკლეა და ნაბიჯებად: ინსტრუქცია, რომელსაც ბოლომდე ვერავინ
   კითხულობს, ინსტრუქცია არ არის.
   ========================================================================== */

function Step({
  icon: Icon,
  children,
}: {
  icon: typeof Share;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-600">
        <Icon size={15} />
      </span>
      <span className="text-gray-700">{children}</span>
    </li>
  );
}

export default function InstallGuide({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const [installed, setInstalled] = useState(false);

  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandalone,
    () => false
  );
  const hasOffer = useSyncExternalStore(subscribeToOffer, readOffer, () => false);
  const platform = useSyncExternalStore(stable, readPlatform, () => "desktop" as const);
  const inApp = useSyncExternalStore(stable, readInAppBrowser, () => false);

  const install = useCallback(async () => {
    const accepted = await promptInstall();
    if (accepted) setInstalled(true);
  }, []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      /* ბუფერზე უფლება ყველგან არ არის. მისამართი ეკრანზე ისედაც წერია,
         ანუ ხელით აკრეფა ყოველთვის შესაძლებელია. */
    }
  }, [url]);

  if (standalone || installed) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-mint-200 bg-mint-50 p-5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-mint-100 text-mint-700">
          <Check size={17} />
        </span>
        <div>
          <p className="font-medium text-mint-700">აპლიკაცია დაყენებულია</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-700">
            გახსენით ტელეფონის ეკრანიდან, ისე როგორც ნებისმიერი სხვა
            აპლიკაცია.
          </p>
        </div>
      </div>
    );
  }

  /* --- სოციალური ქსელის შიდა ბრაუზერი ---
     ჯერ ეს, რადგან აქ დანარჩენი ყველა რჩევა უსარგებლოა. */
  if (inApp) {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-accent-200 bg-accent-50 p-5">
        <div>
          <p className="font-medium text-gray-900">
            ჯერ გახსენით ჩვეულებრივ ბრაუზერში
          </p>
          <p className="mt-1 text-sm leading-relaxed text-gray-700">
            ახლა ამ გვერდს სოციალური ქსელის შიდა ბრაუზერი ხსნის, საიდანაც
            აპლიკაციის დაყენება შეუძლებელია.
          </p>
        </div>

        <ol className="flex flex-col gap-3 text-sm">
          <Step icon={MoreVertical}>
            დააჭირეთ სამ წერტილს ეკრანის კუთხეში
          </Step>
          <Step icon={ArrowUpRight}>
            აირჩიეთ {`„გახსნა ბრაუზერში"`} ან {`„Open in browser"`}
          </Step>
          <Step icon={Download}>იქ დაუბრუნდით ამ გვერდს</Step>
        </ol>

        <div className="flex flex-col gap-2 border-t border-accent-200 pt-4">
          <p className="text-sm text-gray-700">
            ან დააკოპირეთ მისამართი და ჩასვით ბრაუზერში:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-md bg-white px-2.5 py-1.5 font-mono text-sm text-gray-800">
              {url}
            </code>
            <Button size="sm" variant="outline" onClick={copy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "დაკოპირდა" : "კოპირება"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  /* --- ნამდვილი ღილაკი, სადაც ბრაუზერი ამის საშუალებას იძლევა --- */
  if (hasOffer) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <p className="text-sm leading-relaxed text-gray-700">
          თქვენი ბრაუზერი დაყენებას ერთი შეხებით უშვებს.
        </p>
        <Button size="lg" className="w-fit" onClick={install}>
          <Download size={17} />
          აპლიკაციის დაყენება
        </Button>
      </div>
    );
  }

  /* --- iOS: მხოლოდ ხელით --- */
  if (platform === "ios") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-5">
        <p className="text-sm leading-relaxed text-gray-700">
          iPhone-სა და iPad-ზე დაყენება Safari-დან ხდება, სამ ნაბიჯად.
        </p>
        <ol className="flex flex-col gap-3 text-sm">
          <Step icon={Share}>
            დააჭირეთ გაზიარების ღილაკს ეკრანის ქვემოთ
          </Step>
          <Step icon={Plus}>
            ჩამოსქროლეთ და აირჩიეთ {`„ეკრანზე დამატება"`}
          </Step>
          <Step icon={Check}>
            დაადასტურეთ {`„დამატება"`}
          </Step>
        </ol>
        <p className="border-t border-gray-200 pt-4 text-sm text-gray-600">
          თუ გაზიარების მენიუში ეს პუნქტი არ ჩანს, გვერდი Safari-ში
          გახსენით.
        </p>
      </div>
    );
  }

  /* --- Android, სადაც ბრაუზერმა შეთავაზება არ მოგვცა --- */
  if (platform === "android") {
    return (
      <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-5">
        <p className="text-sm leading-relaxed text-gray-700">
          Android-ზე დაყენება ბრაუზერის მენიუდან ხდება.
        </p>
        <ol className="flex flex-col gap-3 text-sm">
          <Step icon={MoreVertical}>
            დააჭირეთ სამ წერტილს ეკრანის ზემოთ
          </Step>
          <Step icon={Download}>
            აირჩიეთ {`„აპლიკაციის დაყენება"`} ან {`„ეკრანზე დამატება"`}
          </Step>
        </ol>
        <p className="border-t border-gray-200 pt-4 text-sm text-gray-600">
          თუ ასეთი პუნქტი არ არის, გვერდი Chrome-ში გახსენით.
        </p>
      </div>
    );
  }

  /* --- კომპიუტერი ---
     აპლიკაციას აზრი ტელეფონზე აქვს, ამიტომ აქ მისამართს ვაძლევთ და არა
     ინსტრუქციას იმისა, რაც კომპიუტერზე ისედაც ბრაუზერშია. */
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-5">
      <p className="text-sm leading-relaxed text-gray-700">
        აპლიკაცია ტელეფონისთვისაა. გახსენით ეს მისამართი ტელეფონის
        ბრაუზერში და დაყენების ღილაკი იქვე გამოჩნდება.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-md bg-gray-50 px-2.5 py-1.5 font-mono text-sm text-gray-800">
          {url}
        </code>
        <Button size="sm" variant="outline" onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "დაკოპირდა" : "კოპირება"}
        </Button>
      </div>
    </div>
  );
}
