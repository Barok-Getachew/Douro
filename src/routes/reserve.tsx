import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarCheck, CheckCircle, Minus, Plus } from "lucide-react";
import { LanguageProvider, useLang, languages } from "@/lib/i18n";
import { SLOT_TIMES, getTakenSlotsFn, submitReservationFn } from "@/lib/reservations";

const title = "Reserve a Table — D'ouro Soul Food Salzburg";

export const Route = createFileRoute("/reserve")({
  component: () => (
    <LanguageProvider>
      <ReservePage />
    </LanguageProvider>
  ),
  head: () => ({
    meta: [
      { title },
      { name: "description", content: "Book a table at D'ouro Soul Food in Salzburg." },
      { property: "og:title", content: title },
    ],
    links: [{ rel: "canonical", href: "/reserve" }],
  }),
});

const dict = {
  title: { en: "Reserve a table", de: "Tisch reservieren", pt: "Reservar mesa" },
  sub: { en: "Open Monday – Saturday, 11:00 – 20:00.", de: "Montag – Samstag, 11:00 – 20:00.", pt: "Segunda a sábado, 11:00 – 20:00." },
  name: { en: "Your name", de: "Ihr Name", pt: "Seu nome" },
  email: { en: "Email", de: "E-Mail", pt: "E-mail" },
  phone: { en: "Phone", de: "Telefon", pt: "Telefone" },
  guests: { en: "Guests", de: "Personen", pt: "Pessoas" },
  date: { en: "Date", de: "Datum", pt: "Data" },
  time: { en: "Time", de: "Uhrzeit", pt: "Horário" },
  notes: { en: "Notes (allergies, high chair…)", de: "Hinweise (Allergien, Kinderstuhl …)", pt: "Observações (alergias, cadeirinha…)" },
  book: { en: "Book table", de: "Tisch buchen", pt: "Reservar" },
  booking: { en: "Booking…", de: "Wird gebucht…", pt: "Reservando…" },
  back: { en: "Back to menu", de: "Zur Speisekarte", pt: "Voltar ao cardápio" },
  doneTitle: { en: "Table reserved!", de: "Tisch reserviert!", pt: "Mesa reservada!" },
  doneBody: { en: "We look forward to seeing you.", de: "Wir freuen uns auf Ihren Besuch.", pt: "Esperamos por você." },
  closedSun: { en: "We are closed on Sundays.", de: "Sonntag ist Ruhetag.", pt: "Fechamos aos domingos." },
  pickTime: { en: "Please choose a time.", de: "Bitte Uhrzeit wählen.", pt: "Escolha um horário." },
  pickDate: { en: "Please choose a date.", de: "Bitte Datum wählen.", pt: "Escolha uma data." },
} as const;

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const field =
  "w-full rounded-xl border border-primary/20 bg-background/40 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary";

function ReservePage() {
  const { lang, setLang } = useLang();
  const tx = (k: keyof typeof dict) => dict[k][lang] ?? dict[k].en;

  const today = useMemo(() => iso(new Date()), []);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [full, setFull] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!date) return;
    let live = true;
    getTakenSlotsFn({ data: { date } })
      .then((r) => live && setFull(r.full))
      .catch(() => live && setFull([]));
    return () => {
      live = false;
    };
  }, [date]);

  const onDate = (v: string) => {
    setError("");
    setTime("");
    if (v && new Date(`${v}T12:00:00`).getDay() === 0) {
      setDate("");
      setError(tx("closedSun"));
      return;
    }
    setDate(v);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!date) return setError(tx("pickDate"));
    if (!time) return setError(tx("pickTime"));
    setBusy(true);
    try {
      await submitReservationFn({ data: { name, email, phone, partySize, date, time, notes } });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
            <ArrowLeft className="size-4" /> {tx("back")}
          </Link>
          <div className="flex gap-1">
            {languages.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`rounded-full px-2.5 py-1 text-xs ${lang === l.code ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-primary"}`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-primary/20 bg-card p-6 shadow-2xl">
          {done ? (
            <div className="flex flex-col items-center py-8 text-center">
              <CheckCircle className="mb-3 size-14 text-primary" />
              <h1 className="font-display text-3xl font-semibold">{tx("doneTitle")}</h1>
              <p className="mt-3 text-sm text-muted-foreground">
                {partySize} · {date} · {time}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{tx("doneBody")}</p>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="mb-2 flex flex-col items-center text-center">
                <div className="mb-3 grid size-12 place-items-center rounded-full border border-primary/20 bg-primary/10 text-primary">
                  <CalendarCheck className="size-6" />
                </div>
                <h1 className="font-display text-3xl font-semibold">{tx("title")}</h1>
                <p className="mt-1 text-xs text-muted-foreground">{tx("sub")}</p>
              </div>

              <input className={field} required maxLength={100} placeholder={tx("name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              <div className="grid grid-cols-2 gap-3">
                <input className={field} required type="email" placeholder={tx("email")} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                <input className={field} required type="tel" placeholder={tx("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">{tx("guests")}</label>
                  <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-background/40 px-2 py-1.5">
                    <button type="button" aria-label="-" onClick={() => setPartySize((n) => Math.max(1, n - 1))} className="grid size-8 place-items-center rounded-full hover:bg-primary/15"><Minus className="size-4" /></button>
                    <span className="text-sm font-semibold">{partySize}</span>
                    <button type="button" aria-label="+" onClick={() => setPartySize((n) => Math.min(12, n + 1))} className="grid size-8 place-items-center rounded-full hover:bg-primary/15"><Plus className="size-4" /></button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">{tx("date")}</label>
                  <input className={field} type="date" min={today} value={date} onChange={(e) => onDate(e.target.value)} />
                </div>
              </div>

              {date && (
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">{tx("time")}</label>
                  <div className="grid grid-cols-4 gap-2">
                    {SLOT_TIMES.map((s) => {
                      const past = date === today && s <= new Date().toTimeString().slice(0, 5);
                      const off = full.includes(s) || past;
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={off}
                          onClick={() => setTime(s)}
                          className={`rounded-lg border px-1 py-2 text-xs transition-colors ${
                            time === s
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-primary/20 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-30 disabled:line-through"
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <textarea className={field} rows={2} maxLength={500} placeholder={tx("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

              <button type="submit" disabled={busy} className="w-full rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
                {busy ? tx("booking") : tx("book")}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
