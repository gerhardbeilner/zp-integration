import { useEffect, useState } from "react";
import { ChevronDown, HelpCircle } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useTenant } from "@/contexts/TenantContext";
import { DEFAULT_ONBOARDING_FAQS, renderFaqText, type OnboardingFaqItem } from "@/lib/onboarding-checks";
import { listOnboardingFaqs } from "@/lib/onboarding-faq.functions";

export function OnboardingFAQ() {
  const { tenant } = useTenant();
  const fetchFaqs = useServerFn(listOnboardingFaqs);
  const [faqs, setFaqs] = useState<OnboardingFaqItem[]>(DEFAULT_ONBOARDING_FAQS);
  const [open, setOpen] = useState<number | null>(0);

  useEffect(() => {
    let cancelled = false;
    fetchFaqs({ data: { tenantId: tenant?.id ?? null } })
      .then((rows) => {
        if (!cancelled && rows.length > 0) setFaqs(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchFaqs, tenant?.id]);

  const vars = {
    companyName: tenant?.name ?? null,
    teamLeaderName: (tenant as any)?.team_leader_name ?? null,
  };

  return (
    <Card className="animate-fade-in">
      <CardContent className="py-5 px-6">
        <div className="flex items-center gap-2 mb-4">
          <HelpCircle className="h-4 w-4 text-foreground" />
          <p className="font-heading font-semibold text-foreground text-sm">Häufige Fragen</p>
        </div>
        <div className="space-y-1">
          {faqs.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={item.id ?? i} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="w-full flex items-center justify-between gap-3 py-3 text-left"
                >
                  <span className="text-sm font-medium text-foreground">{renderFaqText(item.question, vars)}</span>
                  <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <p className="pb-3 pr-7 text-sm text-muted-foreground leading-relaxed">{renderFaqText(item.answer, vars)}</p>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
