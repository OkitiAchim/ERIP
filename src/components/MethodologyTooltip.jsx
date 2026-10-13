import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const explanation =
  "Compares locations within the study area using available terrain, drainage, and land-cover data. It has not been validated against observed floods and is not a flood probability or forecast.";

export default function MethodologyTooltip({
  children,
  className = "",
  focusable = true,
  description = explanation,
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={focusable ? 0 : undefined}
            aria-label={`${children}. ${description}`}
            className={`cursor-help decoration-dotted underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300/70 ${className}`}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="max-w-sm whitespace-normal leading-5">
        {description}
      </TooltipContent>
    </Tooltip>
  );
}
