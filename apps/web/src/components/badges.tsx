import { FlaskConical } from "lucide-react";
import { Badge } from "./ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="warning" className={className} data-testid="demo-badge">
          <FlaskConical className="size-3" /> DEMO DATA
        </Badge>
      </TooltipTrigger>
      <TooltipContent>Synthetic matches between fictional teams, generated for demonstration. Not real results.</TooltipContent>
    </Tooltip>
  );
}

export function SideBadge({ side }: { side: "BLUE" | "RED" }) {
  return <Badge variant={side === "BLUE" ? "blue" : "red"}>{side === "BLUE" ? "Blue" : "Red"}</Badge>;
}

export function ResultBadge({ won }: { won: boolean }) {
  return <Badge variant={won ? "default" : "secondary"}>{won ? "W" : "L"}</Badge>;
}
