"use client";

import { useEffect, useState, type FormEvent } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import KidArt from "@/components/KidArt";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import type { Vendor, VendorStatus } from "@/types";

const statusMessages: Record<VendorStatus, { title: string; text: string }> = {
  pending: {
    title: "განაცხადი მიღებულია",
    text: "თქვენს განაცხადს ადმინისტრატორი განიხილავს. დადასტურებისთანავე ვენდორის პანელი ავტომატურად გაიხსნება.",
  },
  approved: {
    title: "თქვენ უკვე პარტნიორი ხართ",
    text: "გადადით ვენდორის პანელში პროდუქტების ასატვირთად და შეკვეთების სამართავად.",
  },
  rejected: {
    title: "განაცხადი უარყოფილია",
    text: "დამატებითი ინფორმაციისთვის დაგვიკავშირდით.",
  },
  suspended: {
    title: "ანგარიში შეჩერებულია",
    text: "დამატებითი ინფორმაციისთვის დაგვიკავშირდით.",
  },
};

export default function BecomePartnerPage() {
  const { firebaseUser, loading } = useAuth();

  const [existingStatus, setExistingStatus] = useState<VendorStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const [businessName, setBusinessName] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [facebook, setFacebook] = useState("");
  const [instagram, setInstagram] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!firebaseUser) {
      setChecking(false);
      return;
    }
    getDoc(doc(db, COLLECTIONS.vendors, firebaseUser.uid))
      .then((snap) => {
        if (snap.exists()) setExistingStatus((snap.data() as Vendor).status);
      })
      .finally(() => setChecking(false));
  }, [firebaseUser, loading]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!firebaseUser) return;
    setError("");
    setSubmitting(true);

    const now = Date.now();
    const vendor: Vendor = {
      id: firebaseUser.uid,
      ownerUid: firebaseUser.uid,
      businessName: businessName.trim(),
      contacts: {
        phone: phone.trim(),
        ...(whatsapp.trim() ? { whatsapp: whatsapp.trim() } : {}),
        ...(facebook.trim() ? { facebook: facebook.trim() } : {}),
        ...(instagram.trim() ? { instagram: instagram.trim() } : {}),
      },
      status: "pending",
      deliveryFee: null,
      commissionPercent: null,
      pendingBalance: 0,
      createdAt: now,
      updatedAt: now,
      ...(description.trim() ? { description: description.trim() } : {}),
    };

    try {
      await setDoc(doc(db, COLLECTIONS.vendors, firebaseUser.uid), vendor);
      setExistingStatus("pending");
    } catch {
      setError("განაცხადის გაგზავნა ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || checking) {
    return (
      <Container size="form" className="py-16">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (!firebaseUser) {
    return (
      <Container size="form" className="py-16">
        <EmptyState
          title="გახდი პარტნიორი"
          description="განაცხადის გასაგზავნად ჯერ გაიარეთ ავტორიზაცია."
          action={<ButtonLink href="/login">შესვლა</ButtonLink>}
        />
      </Container>
    );
  }

  if (existingStatus) {
    const message = statusMessages[existingStatus];
    return (
      <Container size="form" className="py-16">
        <EmptyState
          title={message.title}
          description={message.text}
          // ილუსტრაცია მხოლოდ დამტკიცების სიხარულზე, ლოდინსა და უარზე არა
          art={
            existingStatus === "approved" ? (
              <KidArt kid={2} className="max-w-32" />
            ) : undefined
          }
          action={
            existingStatus === "approved" ? (
              <ButtonLink href="/vendor">ვენდორის პანელი</ButtonLink>
            ) : undefined
          }
        />
      </Container>
    );
  }

  return (
    <Container size="form" className="py-16">
      <Card className="flex flex-col gap-6 p-7">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold text-gray-900">
            გახდი პარტნიორი
          </h1>
          <p className="text-sm leading-relaxed text-gray-600">
            შეავსეთ ფორმა და ადმინისტრატორის დადასტურების შემდეგ გაგეხსნებათ
            ვენდორის პანელი, სადაც პროდუქტებს ატვირთავთ და შეკვეთებს მართავთ.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field label="ბიზნესის სახელი" required>
            <Input
              type="text"
              required
              minLength={2}
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
            />
          </Field>

          <Field label="საკონტაქტო ტელეფონი" required>
            <Input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>

          <Field
            label="აღწერა"
            hint="რას ყიდით ან რა სერვისს სთავაზობთ მომხმარებელს"
          >
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="WhatsApp">
              <Input
                type="text"
                value={whatsapp}
                onChange={(event) => setWhatsapp(event.target.value)}
              />
            </Field>
            <Field label="Instagram">
              <Input
                type="text"
                value={instagram}
                onChange={(event) => setInstagram(event.target.value)}
              />
            </Field>
          </div>

          <Field label="Facebook გვერდი">
            <Input
              type="text"
              value={facebook}
              onChange={(event) => setFacebook(event.target.value)}
            />
          </Field>

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" full disabled={submitting}>
            {submitting ? "იგზავნება" : "განაცხადის გაგზავნა"}
          </Button>
        </form>
      </Card>
    </Container>
  );
}
