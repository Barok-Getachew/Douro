import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { restaurant as staticRestaurant } from "./menu-data";

export interface ReservationInput {
  name: string;
  email: string;
  phone: string;
  partySize: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes?: string;
}

// Opening: Mon–Sat 11:00–20:00 (last seating 19:00), 30 min slots
export const SLOT_TIMES = [
  "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00",
  "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00",
];
const MAX_PARTY = 12;
const SEATS_PER_SLOT = Number(process.env.RESERVATION_SEATS_PER_SLOT ?? 30);

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function validate(d: ReservationInput): ReservationInput {
  const name = String(d.name ?? "").trim().slice(0, 100);
  const email = String(d.email ?? "").trim().slice(0, 150);
  const phone = String(d.phone ?? "").trim().slice(0, 40);
  const notes = String(d.notes ?? "").trim().slice(0, 500);
  const partySize = Math.floor(Number(d.partySize));
  if (!name) throw new Error("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email.");
  if (phone.replace(/\D/g, "").length < 6) throw new Error("Please enter a valid phone number.");
  if (!(partySize >= 1 && partySize <= MAX_PARTY))
    throw new Error(`For groups over ${MAX_PARTY}, please call us.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) throw new Error("Please choose a date.");
  if (!SLOT_TIMES.includes(d.time)) throw new Error("Please choose a time.");
  const day = new Date(`${d.date}T12:00:00`);
  if (Number.isNaN(day.getTime())) throw new Error("Please choose a date.");
  if (day.getDay() === 0) throw new Error("We are closed on Sundays.");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (new Date(`${d.date}T00:00:00`) < today) throw new Error("That date is in the past.");
  return { name, email, phone, partySize, date: d.date, time: d.time, notes };
}

function getAdminDb() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function getOwnerEmail(db: ReturnType<typeof getAdminDb>): Promise<string> {
  if (process.env.OWNER_EMAIL) return process.env.OWNER_EMAIL;
  if (db) {
    const { data } = await db.from("restaurant").select("email").eq("id", 1).maybeSingle();
    if (data?.email) return data.email as string;
  }
  return staticRestaurant.email;
}

/** Sends via Resend's HTTP API (works on Cloudflare Workers, unlike SMTP). */
async function sendEmail(opts: { to: string; subject: string; html: string; replyTo?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[reservations] RESEND_API_KEY not set — owner email NOT sent");
    return false;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESERVATION_FROM ?? "D'ouro Reservations <onboarding@resend.dev>",
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      reply_to: opts.replyTo,
    }),
  });
  if (!res.ok) {
    console.error("[reservations] email failed", res.status, await res.text());
    return false;
  }
  return true;
}

function chefMessageText(r: ReservationInput, id: number | null) {
  const pretty = new Date(`${r.date}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short",
  });
  return [
    `🍽 New reservation${id ? ` #${id}` : ""}`,
    `${r.name} · ${r.partySize} guests`,
    `${pretty} at ${r.time}`,
    `📞 ${r.phone}`,
    r.notes ? `📝 ${r.notes}` : "",
  ].filter(Boolean).join("\n");
}

/** Telegram bot message (free, instant). */
async function sendTelegram(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
  if (!res.ok) {
    console.error("[reservations] telegram failed", res.status, await res.text());
    return false;
  }
  return true;
}

/** WhatsApp via CallMeBot (free, unofficial — see .env.example for setup). */
async function sendWhatsApp(text: string) {
  const phone = process.env.CALLMEBOT_PHONE;
  const apikey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apikey) return false;
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&apikey=${encodeURIComponent(apikey)}&text=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error("[reservations] whatsapp failed", res.status, await res.text());
    return false;
  }
  return true;
}

/** Notify the chef on every configured channel; one failing never blocks the others. */
async function sendChefMessage(r: ReservationInput, id: number | null) {
  const text = chefMessageText(r, id);
  const results = await Promise.all(
    [sendTelegram, sendWhatsApp].map((send) => send(text).catch((e) => {
      console.error("[reservations] chef message error", e);
      return false;
    })),
  );
  if (!results.some(Boolean))
    console.warn("[reservations] no chef message sent (set TELEGRAM_* and/or CALLMEBOT_* env vars)");
  return results.some(Boolean);
}

function ownerEmailHtml(r: ReservationInput, id: number | null) {
  const pretty = new Date(`${r.date}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#8a7a62">${k}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;
  return `<div style="font-family:Georgia,serif;max-width:480px;margin:auto;color:#2a2118">
    <h2 style="color:#b8860b;margin-bottom:4px">New table reservation</h2>
    <p style="margin-top:0;color:#8a7a62">D'ouro Soul Food${id ? ` · #${id}` : ""}</p>
    <table style="border-collapse:collapse;font-size:15px">
      ${row("Name", esc(r.name))}
      ${row("Guests", String(r.partySize))}
      ${row("Date", esc(pretty))}
      ${row("Time", esc(r.time))}
      ${row("Phone", `<a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>`)}
      ${row("Email", `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`)}
      ${r.notes ? row("Notes", esc(r.notes)) : ""}
    </table>
    <p style="color:#8a7a62;font-size:13px">Reply to this email to contact the guest.</p>
  </div>`;
}

/** Slots already full for a date (so the form can grey them out). */
export const getTakenSlotsFn = createServerFn({ method: "GET" })
  .validator((data: { date: string }) => data)
  .handler(async ({ data }) => {
    const db = getAdminDb();
    if (!db || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return { full: [] as string[] };
    const { data: rows } = await db
      .from("reservations").select("time, party_size").eq("date", data.date).neq("status", "cancelled");
    const used: Record<string, number> = {};
    for (const r of rows ?? []) used[r.time] = (used[r.time] ?? 0) + r.party_size;
    return { full: Object.keys(used).filter((t) => used[t] >= SEATS_PER_SLOT) };
  });

export const submitReservationFn = createServerFn({ method: "POST" })
  .validator((data: ReservationInput) => data)
  .handler(async ({ data }) => {
    const r = validate(data);
    const db = getAdminDb();
    let id: number | null = null;

    if (db) {
      const { data: same } = await db
        .from("reservations").select("party_size").eq("date", r.date).eq("time", r.time).neq("status", "cancelled");
      const used = (same ?? []).reduce((n, x) => n + x.party_size, 0);
      if (used + r.partySize > SEATS_PER_SLOT)
        throw new Error("Sorry, that time is fully booked. Please pick another slot.");
      const { data: row, error } = await db
        .from("reservations")
        .insert({
          name: r.name, email: r.email, phone: r.phone, party_size: r.partySize,
          date: r.date, time: r.time, notes: r.notes || null,
        })
        .select("id").single();
      if (error) {
        console.error("[reservations] insert failed", error.message);
        throw new Error("We couldn't save your reservation. Please call us instead.");
      }
      id = row.id;
    }

    // Reservation is saved — now notify the owner. A mail failure must not undo the booking.
    let emailed = false;
    try {
      const to = await getOwnerEmail(db);
      emailed = await sendEmail({
        to,
        replyTo: r.email,
        subject: `New reservation: ${r.partySize} guests · ${r.date} ${r.time} · ${r.name}`,
        html: ownerEmailHtml(r, id),
      });
    } catch (e) {
      console.error("[reservations] email error", e);
    }
    let messaged = false;
    try {
      messaged = await sendChefMessage(r, id);
    } catch (e) {
      console.error("[reservations] chef message error", e);
    }
    if (!db && !emailed && !messaged) throw new Error("Reservations are not configured yet. Please call us.");
    return { ok: true, id, emailed, messaged };
  });
