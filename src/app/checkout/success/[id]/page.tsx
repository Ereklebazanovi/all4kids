"use client";

import { use, useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { CircleX } from "lucide-react";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import KidArt from "@/components/KidArt";
import { ButtonLink } from "@/components/ui/Button";
import { Card, Container, Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import type { Order } from "@/types";

export default function OrderResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { firebaseUser, loading } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    getDoc(doc(db, COLLECTIONS.orders, id))
      .then((snap) => {
        if (snap.exists()) setOrder({ ...(snap.data() as Order), id: snap.id });
      })
      .finally(() => setChecking(false));
  }, [id, firebaseUser, loading]);

  if (loading || checking) {
    return (
      <Container size="form" className="py-20">
        <Skeleton className="h-48" />
      </Container>
    );
  }

  const paid = order?.paymentStatus === "paid";

  return (
    <Container size="form" className="py-20">
      <div className="flex flex-col items-center gap-4 text-center">
        {/* ილუსტრაცია მხოლოდ სიხარულის მომენტში. ჩავარდნილ გადახდაზე
            მოხტუნავე ბავშვი მომხმარებელს დასცინიდა. */}
        {paid ? (
          <KidArt kid={7} className="max-w-40 sm:max-w-48" />
        ) : (
          <CircleX size={52} className="text-primary-500" strokeWidth={1.5} />
        )}

        <h1 className="font-display text-2xl font-bold text-gray-900">
          {paid ? "შეკვეთა მიღებულია" : "გადახდა ვერ შესრულდა"}
        </h1>

        <p className="max-w-sm leading-relaxed text-gray-600">
          {paid
            ? "გმადლობთ! გამყიდველები შეტყობინებას მიიღებენ და დაგიკავშირდებიან მიტანის დასაზუსტებლად."
            : "თანხა არ ჩამოჭრილა და პროდუქტები მარაგში დაბრუნდა. შეგიძლიათ ხელახლა სცადოთ."}
        </p>

        {order && (
          <Card className="w-full p-4 text-left">
            <div className="flex justify-between text-sm text-gray-600">
              <span>შეკვეთის ნომერი</span>
              <span className="font-mono text-xs">{order.id.slice(0, 12)}</span>
            </div>
            <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
              <span>თანხა</span>
              <span>{gel(order.totalAmount)}</span>
            </div>
          </Card>
        )}

        <ButtonLink href="/products" size="lg" className="mt-2">
          შოპინგის გაგრძელება
        </ButtonLink>
      </div>
    </Container>
  );
}
