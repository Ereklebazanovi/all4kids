import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState } from "@/components/ui/Surface";

export default function VendorBookingsPage() {
  return (
    <>
      <PanelHeading title="ჯავშნები" />
      <EmptyState
        title="ჯავშნები ჯერ არ არის"
        description="სერვისების მოდულის გაშვების შემდეგ კლიენტების ჯავშნის მოთხოვნები აქ გამოჩნდება."
      />
    </>
  );
}
