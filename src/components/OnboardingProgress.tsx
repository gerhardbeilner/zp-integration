import { Link, useLocation } from "@/lib/router-compat";
import { Check, ArrowRight, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface OnboardingProgressProps {
  profileComplete: boolean;
  contractSigned: boolean;
  kycSubmitted: boolean;
  approved: boolean;
}

interface StepDef {
  key: string;
  label: string;
  duration: string;
  href: string;
  done: boolean;
}

export function OnboardingProgress({
  profileComplete,
  contractSigned,
  kycSubmitted,
  approved,
}: OnboardingProgressProps) {
  const location = useLocation();

  if (profileComplete && contractSigned && kycSubmitted && approved) {
    return null;
  }

  const steps: StepDef[] = [
    { key: "profile", label: "Angaben ergänzen", duration: "ca. 2 Min.", href: "/complete-profile", done: profileComplete },
    { key: "contract", label: "Vertrag unterschreiben", duration: "ca. 2 Min.", href: "/contract", done: contractSigned },
    { key: "kyc", label: "Ausweis prüfen", duration: "ca. 3 Min.", href: "/verification", done: kycSubmitted },
    { key: "approval", label: "Freigabe", duration: "meist am selben Tag", href: "/dashboard", done: approved },
  ];

  const nextStep = steps.find((s) => !s.done) ?? steps[steps.length - 1]!;
  const onNextRoute = location.pathname.startsWith(nextStep.href);

  return (
    <div className="px-3 sm:px-6 pt-3">
      <div className="rounded-2xl border border-border bg-card/90 px-4 py-3 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
            {steps.map((s, idx) => {
              const isCurrent = s.key === nextStep.key;
              return (
                <li
                  key={s.key}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors",
                    s.done && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                    isCurrent && !s.done && "bg-primary/10 text-foreground font-medium ring-1 ring-primary/30",
                    !s.done && !isCurrent && "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      s.done && "bg-emerald-600 text-white",
                      isCurrent && !s.done && "bg-primary text-primary-foreground",
                      !s.done && !isCurrent && "bg-muted text-muted-foreground",
                    )}
                  >
                    {s.done ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <div className="min-w-0 leading-tight">
                    <div className="truncate">{s.label}</div>
                    <div className="flex items-center gap-1 text-[10px] opacity-75">
                      <Clock className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">{s.duration}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {!onNextRoute && (
            <Button asChild size="sm" className="shrink-0 gap-1.5 self-start lg:self-center">
              <Link to={nextStep.href as any}>
                Weiter
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}