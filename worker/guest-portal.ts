import type { GuestContact } from "../lib/client-profile";

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
const cookie = (value: string, age: number) => ({
  "Set-Cookie": `__Host-aurela_guest=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`,
});
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");

async function hash(value: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}

function normalizeName(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("es-AR");
}

function normalizeCode(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validMapsUrl(value: unknown): string | null | undefined {
  if (value === "" || value === null) return null;
  if (typeof value !== "string" || value.length > 500) return undefined;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const allowed = host === "maps.app.goo.gl" || host === "maps.google.com" ||
      ((host === "google.com" || host === "www.google.com") && url.pathname.startsWith("/maps")) ||
      (host === "goo.gl" && url.pathname.startsWith("/maps"));
    return url.protocol === "https:" && allowed && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function validDriveUrl(value: unknown): string | null | undefined {
  if (value === "" || value === null) return null;
  if (typeof value !== "string" || value.length > 500) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase() === "drive.google.com" && !url.username && !url.password
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function parseContacts(value: unknown): GuestContact[] | null {
  if (!Array.isArray(value) || value.length > 12) return null;
  const contacts: GuestContact[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const contact = item as Record<string, unknown>;
    const id = typeof contact.id === "string" && /^[a-f0-9-]{16,40}$/i.test(contact.id) ? contact.id : crypto.randomUUID();
    const label = typeof contact.label === "string" ? contact.label.trim().slice(0, 80) : "";
    const phone = typeof contact.phone === "string" ? contact.phone.trim().slice(0, 32) : "";
    const digits = phone.replace(/\D/g, "");
    if (!label || digits.length < 7 || digits.length > 15 || !/^\+?[\d\s().-]+$/.test(phone)) return null;
    contacts.push({ id, label, phone });
  }
  return contacts;
}

async function rateLimitKey(db: D1Database, request: Request, slug: string) {
  const address = request.headers.get("cf-connecting-ip") || "local";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${address}\0${slug}`));
  const key = `guest:${hex(digest)}`;
  const timestamp = Date.now();
  const row = await db.prepare(`INSERT INTO attempts(id,count,until) VALUES (?,1,?)
    ON CONFLICT(id) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,
    until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count`)
    .bind(key, timestamp + 600_000, timestamp, timestamp).first<{ count: number }>();
  return { key, limited: (row?.count ?? 0) > 10 };
}

function guestToken(request: Request) {
  return request.headers.get("cookie")?.match(/(?:^|; *)__Host-aurela_guest=([a-f0-9-]+)/)?.[1] || "";
}

export async function handleGuestRequest(request: Request, db: D1Database, path: string, url: URL): Promise<Response | null> {
  if (path === "invitados/verificar" && request.method === "POST") {
    const body = await request.json() as Record<string, unknown>;
    const slug = typeof body.slug === "string" ? body.slug.slice(0, 80) : "";
    const first = typeof body.partnerOne === "string" ? body.partnerOne : "";
    const second = typeof body.partnerTwo === "string" ? body.partnerTwo : "";
    const date = body.eventDate;
    const submittedCode = typeof body.code === "string" ? normalizeCode(body.code) : "";
    if (!slug || first.length > 100 || second.length > 100 || !validDate(date) || !/^[A-HJ-NP-Z2-9]{10}$/.test(submittedCode)) {
      return json({ error: "Revisá los nombres, la fecha y el código." }, 400);
    }

    const limit = await rateLimitKey(db, request, slug);
    if (limit.limited) return json({ error: "Hubo varios intentos. Esperá diez minutos y volvé a probar." }, 429);

    const profile = await db.prepare(`SELECT dni, partner_one AS partnerOne, partner_two AS partnerTwo,
      event_date AS eventDate, invite_salt AS inviteSalt, invite_hash AS inviteHash
      FROM client_profiles WHERE guest_slug=?`).bind(slug)
      .first<{ dni: string; partnerOne: string | null; partnerTwo: string | null; eventDate: string | null; inviteSalt: string | null; inviteHash: string | null }>();
    const salt = profile?.inviteSalt || "aurela-guest-inactive-event";
    const submittedHash = await hash(submittedCode, salt);
    const names = [normalizeName(first), normalizeName(second)].sort();
    const actualNames = [normalizeName(profile?.partnerOne || ""), normalizeName(profile?.partnerTwo || "")].sort();
    const valid = !!profile?.inviteHash && names[0] !== "" && names[0] === actualNames[0] && names[1] === actualNames[1] &&
      profile.eventDate === date && submittedHash === profile.inviteHash;
    if (!valid) return json({ error: "El evento o el código no coinciden." }, 401);

    await db.prepare("DELETE FROM attempts WHERE id=?").bind(limit.key).run();
    const token = crypto.randomUUID() + crypto.randomUUID();
    const expires = Date.now() + 8 * 60 * 60 * 1000;
    await db.prepare("INSERT INTO guest_sessions(token,dni,expires) VALUES (?,?,?)").bind(token, profile.dni, expires).run();
    return json({ ok: true }, 200, cookie(token, 8 * 60 * 60));
  }

  if (path === "invitados/salir" && request.method === "POST") {
    await db.prepare("DELETE FROM guest_sessions WHERE token=?").bind(guestToken(request)).run();
    return json({ ok: true }, 200, { "Set-Cookie": "__Host-aurela_guest=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0" });
  }

  if (path === "invitados/informacion" && request.method === "GET") {
    const slug = url.searchParams.get("slug") || "";
    const session = await db.prepare(`SELECT s.dni FROM guest_sessions s JOIN client_profiles p ON p.dni=s.dni
      WHERE s.token=? AND s.expires>? AND p.guest_slug=?`).bind(guestToken(request), Date.now(), slug).first<{ dni: string }>();
    if (!session) return json({ error: "Ingresá con los datos de tu invitación." }, 401);
    const profile = await db.prepare(`SELECT event, partner_one AS partnerOne, partner_two AS partnerTwo,
      event_date AS eventDate, maps_url AS mapsUrl, drive_url AS driveUrl, contacts_json AS contactsJson
      FROM client_profiles WHERE dni=?`).bind(session.dni)
      .first<{ event: string; partnerOne: string | null; partnerTwo: string | null; eventDate: string | null; mapsUrl: string | null; driveUrl: string | null; contactsJson: string }>();
    if (!profile) return json({ error: "Este evento no está disponible." }, 404);
    let contacts: GuestContact[] = [];
    try { contacts = JSON.parse(profile.contactsJson) as GuestContact[]; } catch { contacts = []; }
    return json({ event: profile.event, partnerOne: profile.partnerOne, partnerTwo: profile.partnerTwo,
      eventDate: profile.eventDate, mapsUrl: profile.mapsUrl, driveUrl: profile.driveUrl, contacts });
  }

  return null;
}

export async function handleClientEventRequest(request: Request, db: D1Database, path: string, dni: string): Promise<Response | null> {
  if (path === "evento/configuracion" && request.method === "POST") {
    const body = await request.json() as Record<string, unknown>;
    const partnerOne = typeof body.partnerOne === "string" ? body.partnerOne.trim() : "";
    const partnerTwo = typeof body.partnerTwo === "string" ? body.partnerTwo.trim() : "";
    if (!partnerOne || !partnerTwo || partnerOne.length > 100 || partnerTwo.length > 100 || !validDate(body.eventDate)) {
      return json({ error: "Completá los nombres de los novios y la fecha del evento." }, 400);
    }
    const mapsUrl = validMapsUrl(body.mapsUrl);
    const driveUrl = validDriveUrl(body.driveUrl);
    const contacts = parseContacts(body.contacts);
    if (mapsUrl === undefined) return json({ error: "Ingresá un enlace HTTPS válido de Google Maps." }, 400);
    if (driveUrl === undefined) return json({ error: "Ingresá un enlace HTTPS válido de Google Drive." }, 400);
    if (!contacts) return json({ error: "Revisá los teléfonos agregados (máximo 12)." }, 400);
    const current = await db.prepare(`SELECT partner_one AS partnerOne, partner_two AS partnerTwo,
      event_date AS eventDate, guest_slug AS guestSlug, invite_hash AS inviteHash FROM client_profiles WHERE dni=?`).bind(dni)
      .first<{ partnerOne: string | null; partnerTwo: string | null; eventDate: string | null; guestSlug: string | null; inviteHash: string | null }>();
    if (!current) return json({ error: "No encontramos los datos de tu evento." }, 404);
    const identityChanged = current.partnerOne !== partnerOne || current.partnerTwo !== partnerTwo || current.eventDate !== body.eventDate;
    const guestSlug = current.guestSlug || crypto.randomUUID().replace(/-/g, "");
    await db.prepare(`UPDATE client_profiles SET partner_one=?,partner_two=?,event_date=?,maps_url=?,drive_url=?,
      contacts_json=?,guest_slug=?,invite_salt=CASE WHEN ? THEN NULL ELSE invite_salt END,
      invite_hash=CASE WHEN ? THEN NULL ELSE invite_hash END WHERE dni=?`)
      .bind(partnerOne, partnerTwo, body.eventDate, mapsUrl, driveUrl, JSON.stringify(contacts), guestSlug,
        identityChanged ? 1 : 0, identityChanged ? 1 : 0, dni).run();
    if (identityChanged) await db.prepare("DELETE FROM guest_sessions WHERE dni=?").bind(dni).run();
    return json({ ok: true, guestSlug, hasGuestCode: !identityChanged && Boolean(current.inviteHash) });
  }

  if (path === "evento/codigo" && request.method === "POST") {
    const profile = await db.prepare(`SELECT partner_one AS partnerOne, partner_two AS partnerTwo,
      event_date AS eventDate, guest_slug AS guestSlug, invite_hash AS inviteHash FROM client_profiles WHERE dni=?`).bind(dni)
      .first<{ partnerOne: string | null; partnerTwo: string | null; eventDate: string | null; guestSlug: string | null; inviteHash: string | null }>();
    if (!profile || !profile.partnerOne || !profile.partnerTwo || !validDate(profile.eventDate)) {
      return json({ error: "Guardá primero los nombres de los novios y la fecha del evento." }, 400);
    }
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const random = crypto.getRandomValues(new Uint8Array(10));
    const compactCode = Array.from(random, value => alphabet[value % alphabet.length]).join("");
    const salt = crypto.randomUUID();
    const digest = await hash(compactCode, salt);
    const guestSlug = profile.guestSlug || crypto.randomUUID().replace(/-/g, "");
    await db.prepare("DELETE FROM guest_sessions WHERE dni=?").bind(dni).run();
    await db.prepare("UPDATE client_profiles SET guest_slug=?,invite_salt=?,invite_hash=? WHERE dni=?")
      .bind(guestSlug, salt, digest, dni).run();
    return json({ ok: true, guestSlug, code: `${compactCode.slice(0, 5)}-${compactCode.slice(5)}`, hasGuestCode: true });
  }
  return null;
}
