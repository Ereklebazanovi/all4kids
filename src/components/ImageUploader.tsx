"use client";

import { CldImage } from "next-cloudinary";
import { ImagePlus, X } from "lucide-react";
import UploadWidget from "@/components/UploadWidget";

interface Props {
  images: string[];
  onAdd: (publicId: string) => void;
  onRemove: (publicId: string) => void;
  max?: number;
}

/** სურათების ატვირთვა პირდაპირ Cloudinary-ზე */
export default function ImageUploader({
  images,
  onAdd,
  onRemove,
  max = 5,
}: Props) {
  return (
    <div className="flex flex-wrap gap-3">
      {images.map((id, index) => (
        <div key={id} className="relative">
          <CldImage
            src={id}
            width={192}
            height={192}
            crop="fill"
            alt=""
            className="h-24 w-24 rounded-md border border-gray-200 object-cover"
          />
          {index === 0 && (
            <span className="label-caps absolute bottom-0 left-0 right-0 bg-gray-900/75 py-0.5 text-center text-white">
              მთავარი
            </span>
          )}
          <button
            type="button"
            onClick={() => onRemove(id)}
            className="absolute -right-2 -top-2 rounded-full bg-gray-900 p-1 text-white transition-colors hover:bg-primary-600"
            aria-label="ფოტოს წაშლა"
          >
            <X size={12} />
          </button>
        </div>
      ))}

      {/* ვიჯეტი ყოველთვის მიმაგრებულია, ღილაკი კი ლიმიტზე ქრება.

          ადრე მთელი ვიჯეტი იხსნებოდა პირობით, ანუ ბოლო ფოტოს ატვირთვა მას
          სწორედ მაშინ ხსნიდა, როცა მისი ფენა ღია იყო. შედეგად გვერდზე რჩებოდა
          უხილავი, სრულეკრანიანი iframe: სქროლი კვდებოდა და დაწკაპუნებები
          ფენას ხვდებოდა. იხ. `src/components/UploadWidget.tsx`. */}
      <UploadWidget
        maxFiles={Math.max(1, max - images.length)}
        onUploaded={(asset) => onAdd(asset.publicId)}
      >
        {(open) =>
          images.length >= max ? null : (
            <button
              type="button"
              onClick={open}
              className="flex h-24 w-24 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-gray-300 text-xs text-gray-500 transition-colors hover:border-primary-400 hover:bg-primary-50 hover:text-primary-600"
            >
              <ImagePlus size={20} />
              ატვირთვა
            </button>
          )
        }
      </UploadWidget>
    </div>
  );
}
