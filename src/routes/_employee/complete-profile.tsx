import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import StepPersonalData from "@/components/register/StepPersonalData";
import StepAddress from "@/components/register/StepAddress";
import StepEmployment from "@/components/register/StepEmployment";
import { OnboardingTrustBox } from "@/components/OnboardingTrustBox";
import { prefillMyProfileFromApplication } from "@/lib/employee-onboarding.functions";

const toDateOnly = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const Route = createFileRoute("/_employee/complete-profile")({
  component: CompleteProfilePage,
});

function CompleteProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [subStep, setSubStep] = useState<0 | 1 | 2>(0);
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);

  const [birthDate, setBirthDate] = useState("");
  const [birthPlace, setBirthPlace] = useState("");
  const [phone, setPhone] = useState("");
  const [nationality, setNationality] = useState("");

  const [street, setStreet] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [city, setCity] = useState("");
  const [livingOver3Years, setLivingOver3Years] = useState<boolean | null>(null);
  const [livingSince, setLivingSince] = useState("");
  const [previousStreet, setPreviousStreet] = useState("");
  const [previousZip, setPreviousZip] = useState("");
  const [previousCity, setPreviousCity] = useState("");

  const [employmentType, setEmploymentType] = useState("");
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [allowedTypes, setAllowedTypes] = useState<string[]>([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const [profRes, appPre] = await Promise.all([
          supabase
            .from("profiles")
            .select("tenant_id, birth_date, birth_place, phone, nationality, street, zip_code, city, living_since, previous_address, employment_type, employment_start_date")
            .eq("user_id", user.id)
            .maybeSingle(),
          prefillMyProfileFromApplication().catch(() => null),
        ]);
        if (cancelled) return;
        const p: any = profRes.data;
        if (p?.birth_date) setBirthDate(p.birth_date);
        if (p?.birth_place) setBirthPlace(p.birth_place);
        if (p?.phone) setPhone(p.phone);
        else if (appPre?.phone) setPhone(appPre.phone);
        if (p?.nationality) setNationality(p.nationality);
        if (p?.street) setStreet(p.street);
        else if (appPre?.street) setStreet(appPre.street);
        if (p?.zip_code) setZipCode(p.zip_code);
        else if (appPre?.zipCode) setZipCode(appPre.zipCode);
        if (p?.city) setCity(p.city);
        else if (appPre?.city) setCity(appPre.city);
        if (p?.living_since) {
          setLivingSince(p.living_since);
          setLivingOver3Years(!p.previous_address);
        }
        if (p?.employment_type) setEmploymentType(p.employment_type);
        if (p?.employment_start_date) setStartDate(new Date(`${p.employment_start_date}T00:00:00`));

        if (p?.tenant_id) {
          const { data: t } = await (supabase.from("tenants") as any)
            .select("allowed_employment_types")
            .eq("id", p.tenant_id)
            .maybeSingle();
          if (!cancelled && Array.isArray(t?.allowed_employment_types) && t.allowed_employment_types.length > 0) {
            setAllowedTypes(t.allowed_employment_types);
          }
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    if (!employmentType || !startDate) {
      toast({ title: "Fehler", description: "Bitte Anstellungsart und Startdatum wählen.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const address = `${street.trim()}, ${zipCode.trim()} ${city.trim()}`;
      const prevAddr = !livingOver3Years && previousStreet.trim()
        ? `${previousStreet.trim()}, ${previousZip.trim()} ${previousCity.trim()}`
        : null;

      const { error } = await supabase
        .from("profiles")
        .update({
          birth_date: birthDate,
          birth_place: birthPlace.trim(),
          nationality: nationality.trim(),
          phone: phone.trim(),
          street: street.trim(),
          zip_code: zipCode.trim(),
          city: city.trim(),
          address,
          living_since: livingSince || null,
          previous_address: prevAddr,
          employment_type: employmentType as "minijob" | "teilzeit" | "vollzeit",
          employment_start_date: toDateOnly(startDate),
        })
        .eq("user_id", user.id);

      if (error) throw error;
      if (phone.trim()) {
        await supabase.auth.updateUser({ phone: phone.trim() }).catch(() => {});
      }
      toast({ title: "Angaben gespeichert", description: "Jetzt kannst du deinen Arbeitsvertrag prüfen." });
      navigate("/contract");
    } catch (err: any) {
      toast({ title: "Fehler", description: err.message ?? "Speichern fehlgeschlagen", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (initializing) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Daten werden geladen…</div>;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-xl mx-auto space-y-5">
      <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
        <strong>Diese Angaben brauchen wir für deinen Arbeitsvertrag</strong> (ca. 2 Minuten, Schritt {subStep + 1} von 3).
      </div>

      <Card>
        <CardContent className="pt-6 pb-6">
          {subStep === 0 && (
            <StepPersonalData
              birthDate={birthDate} birthPlace={birthPlace} phone={phone} nationality={nationality}
              setBirthDate={setBirthDate} setBirthPlace={setBirthPlace} setPhone={setPhone} setNationality={setNationality}
              onNext={() => {
                if (!birthDate || !birthPlace.trim() || !phone.trim() || !nationality.trim()) {
                  toast({ title: "Fehler", description: "Bitte alle Pflichtfelder ausfüllen.", variant: "destructive" });
                  return;
                }
                setSubStep(1);
              }}
              onBack={() => navigate("/dashboard")}
              loading={loading}
            />
          )}
          {subStep === 1 && (
            <StepAddress
              street={street} zipCode={zipCode} city={city}
              setStreet={setStreet} setZipCode={setZipCode} setCity={setCity}
              livingOver3Years={livingOver3Years} setLivingOver3Years={setLivingOver3Years}
              livingSince={livingSince} setLivingSince={setLivingSince}
              previousStreet={previousStreet} previousZip={previousZip} previousCity={previousCity}
              setPreviousStreet={setPreviousStreet} setPreviousZip={setPreviousZip} setPreviousCity={setPreviousCity}
              onNext={() => {
                if (!street.trim() || !zipCode.trim() || !city.trim()) {
                  toast({ title: "Fehler", description: "Bitte alle Pflichtfelder ausfüllen.", variant: "destructive" });
                  return;
                }
                if (livingOver3Years === null || !livingSince) {
                  toast({ title: "Fehler", description: "Bitte Wohndauer auswählen und Datum angeben.", variant: "destructive" });
                  return;
                }
                if (!livingOver3Years && (!previousStreet.trim() || !previousZip.trim() || !previousCity.trim())) {
                  toast({ title: "Fehler", description: "Bitte vorherige Adresse vollständig angeben.", variant: "destructive" });
                  return;
                }
                setSubStep(2);
              }}
              onBack={() => setSubStep(0)}
              loading={loading}
            />
          )}
          {subStep === 2 && (
            <StepEmployment
              employmentType={employmentType} setEmploymentType={setEmploymentType}
              allowedTypes={allowedTypes}
              startDate={startDate} setStartDate={setStartDate}
              password="" setPassword={() => {}}
              hidePassword
              submitLabel="Speichern & weiter zum Vertrag"
              onNext={handleSave}
              onBack={() => setSubStep(1)}
              loading={loading}
            />
          )}
        </CardContent>
      </Card>

      <OnboardingTrustBox focus="contract" />
    </div>
  );
}