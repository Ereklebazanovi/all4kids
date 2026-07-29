"use client";

import { Field, Select } from "@/components/ui/Field";
import { CITIES } from "@/lib/regions";

/**
 * ქალაქის არჩევა სიიდან და არა თავისუფალი ტექსტით.
 *
 * მიზეზი: მიტანის ზონა ქალაქზეა დამოკიდებული, ხოლო აკრეფილი „თბილისი",
 * „თბილიში" და „Tbilisi" სამი სხვადასხვა ტექსტია. არჩეული კი ერთი
 * მნიშვნელობა, რომელსაც სერვერიც ცნობს.
 */
export default function CityPicker({
  value,
  onChange,
  label = "ქალაქი",
  hint,
}: {
  value: string;
  onChange: (city: string) => void;
  label?: string;
  hint?: string;
}) {
  return (
    <Field label={label} required hint={hint}>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        {CITIES.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </Select>
    </Field>
  );
}
