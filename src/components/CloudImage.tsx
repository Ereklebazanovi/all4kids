"use client";

import { CldImage, type CldImageProps } from "next-cloudinary";

/**
 * CldImage კლიენტის კომპონენტია (შიგნით useState-ს იყენებს), ამიტომ სერვერულ
 * გვერდებზე პირდაპირ ვერ გამოიყენება. ეს wrapper ქმნის კლიენტის საზღვარს, * გვერდი სერვერზე რჩება (SEO-სთვის), სურათი კი კლიენტის კომპონენტად ირენდერება.
 */
export default function CloudImage(props: CldImageProps) {
  return <CldImage {...props} />;
}
