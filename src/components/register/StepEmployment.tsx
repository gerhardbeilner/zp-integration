import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowRight, ArrowLeft, Briefcase, CheckCircle2, CalendarDays, Lock } from "lucide-react";

import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, isBefore, isSameDay, startOfDay } from "date-fns";
import { de } from "date-fns/locale";

interface Props {
  employmentType: string;
  setEmploymentType: (v: string) => void;
  /** Vom Mandanten freigegebene Vertragsarten (Default: alle). */
  allowedTypes?: string[];
  startDate: Date | undefined;
  setStartDate: (v: Date | undefined) => void;
  /** Passwort steht bewusst am Ende — vorne wirkte es wie eine Mauer. */
  password: string;
  setPassword: (v: string) => void;
  hidePassword?: boolean;
  submitLabel?: string;
  onNext: () => void;
  onBack: () => void;
  loading: boolean;
}


const OPTIONS = [
  { value: "minijob", label: "Minijob", desc: "Bis 603 € / Monat, flexibel" },
  { value: "teilzeit", label: "Teilzeit", desc: "25 Stunden / Woche" },
  { value: "vollzeit", label: "Vollzeit", desc: "40 Stunden / Woche" },
];

export default function StepEmployment({ employmentType, setEmploymentType, allowedTypes, startDate, setStartDate, password, setPassword, hidePassword = false, submitLabel, onNext, onBack, loading }: Props) {
  const minDate = startOfDay(new Date());
  useEffect(() => {
    if (!startDate) setStartDate(startOfDay(new Date()));
  }, [startDate, setStartDate]);
  const options = OPTIONS.filter((o) => !allowedTypes?.length || allowedTypes.includes(o.value));

  return (
    <div className="space-y-5">
      <div className="text-center mb-6">
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
          <Briefcase className="h-6 w-6 text-primary" />
        </div>
        <h2 className="text-2xl font-heading font-bold text-foreground">Beschäftigungsart</h2>
        <p className="text-sm text-muted-foreground mt-1">Wähle die passende Vertragsart und dein Startdatum</p>
      </div>
      <div className="space-y-3">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setEmploymentType(opt.value)}
            className={cn(
              "w-full flex items-center gap-4 p-4 rounded-xl border-2 transition-all text-left",
              employmentType === opt.value
                ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                : "border-border hover:border-primary/30 hover:bg-muted/50"
            )}
          >
            <div className={cn(
              "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
              employmentType === opt.value ? "bg-primary/10" : "bg-muted"
            )}>
              <Briefcase className={cn("h-5 w-5", employmentType === opt.value ? "text-primary" : "text-muted-foreground")} />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{opt.label}</p>
              <p className="text-xs text-muted-foreground">{opt.desc}</p>
            </div>
            {employmentType === opt.value && <CheckCircle2 className="h-5 w-5 text-primary ml-auto shrink-0" />}
          </button>
        ))}
      </div>

      {/* Start Date */}
      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" /> Gewünschtes Startdatum
        </label>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className={cn("w-full justify-start text-left font-normal h-11", !startDate && "text-muted-foreground")}>
              <CalendarDays className="h-4 w-4 mr-2" />
              {startDate ? `${isSameDay(startDate, minDate) ? "Ab sofort · " : ""}${format(startDate, "PPP", { locale: de })}` : "Startdatum wählen"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              required
              selected={startDate}
              onSelect={setStartDate}
              disabled={(date) => isBefore(startOfDay(date), minDate)}
              initialFocus
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        </Popover>
        <p className="text-[10px] text-muted-foreground">Ab sofort oder zu einem späteren Datum – wählen Sie Ihren gewünschten Start.</p>
      </div>

      {!hidePassword && (
        <div className="space-y-1.5 pt-2 border-t">
          <label className="text-sm font-medium text-foreground flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Passwort für Ihren Zugang *
          </label>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mindestens 6 Zeichen"
            className="h-11"
          />
          <p className="text-[11px] text-muted-foreground">
            Damit melden Sie sich künftig im Portal an – letzter Schritt, dann sind Sie fertig.
          </p>
        </div>
      )}

      <Button
        onClick={onNext}
        disabled={loading || !employmentType || !startDate || (!hidePassword && password.length < 6)}
        className="w-full h-12 text-base font-semibold gap-2"
      >
        {loading ? "Wird gespeichert…" : submitLabel ?? "Registrierung abschließen"}
        {!loading && <ArrowRight className="h-4 w-4" />}
      </Button>

      <Button variant="ghost" size="sm" onClick={onBack} className="w-full text-muted-foreground gap-1">
        <ArrowLeft className="h-3.5 w-3.5" /> Zurück
      </Button>
    </div>
  );
}
