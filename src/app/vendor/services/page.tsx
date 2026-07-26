import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState } from "@/components/ui/Surface";

export default function VendorServicesPage() {
  return (
    <>
      <PanelHeading title="სერვისები" />
      <EmptyState
        title="სერვისების მოდული მზადდება"
        description="მალე შეძლებთ სერვისების განთავსებას და კლიენტებისგან ჯავშნის მოთხოვნების მიღებას."
      />
    </>
  );
}
