import type { ImportBatchDto } from "@nexus/shared";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const LABEL: Record<ImportBatchDto["status"], string> = {
  PENDING: "Queued",
  PROCESSING: "Processing",
  COMPLETED: "Completed",
  COMPLETED_WITH_ERRORS: "Completed with issues",
  FAILED: "Failed",
};

export function ImportStatusBadge({ status }: { status: ImportBatchDto["status"] }) {
  const variant = status === "COMPLETED" ? "default" : status === "COMPLETED_WITH_ERRORS" ? "warning" : status === "FAILED" ? "destructive" : "secondary";
  return (
    <Badge variant={variant}>
      {status === "PROCESSING" || status === "PENDING" ? <Loader2 className="size-3 animate-spin" /> : null}
      {LABEL[status]}
    </Badge>
  );
}
