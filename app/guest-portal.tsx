"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CalendarDays, ExternalLink, Images, LockKeyhole, MapPin, Phone } from "lucide-react";
import type { GuestContact } from "../lib/client-profile";

type GuestInfo = {
  event: string;
  partnerOne: string | null;
  partnerTwo: string | null;
  eventDate: string | null;
  mapsUrl: string | null;
  driveUrl: string | null;
  contacts: GuestContact[];
};

const emergencyContacts = [
  { label: "Emergencias", phone: "911" },
  { label: "Policía", phone: "101" },
  { label: "Bomberos", phone: "100" },
  { label: "Ambulancia", phone: "107" },
  { label: "Defensa Civil", phone: "103" },
];

export default function GuestPortal({ slug }: { slug: string }) {
  const [info, setInfo] = useState<GuestInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    fetch(`/api/invitados/informacion?${new URLSearchParams({ slug })}`, { cache: "no-store" })
      .then(async response => {
        if (!response.ok) return null;
        return await response.json() as GuestInfo;
      })
      .then(result => { if (current && result) setInfo(result); })
      .catch(() => { if (current) setError("No pudimos conectar. Revisá tu conexión e intentá de nuevo."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [slug]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/invitados/verificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), slug }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Los datos no coinciden.");
      const details = await fetch(`/api/invitados/informacion?${new URLSearchParams({ slug })}`, { cache: "no-store" });
      if (!details.ok) throw new Error("No pudimos abrir la información del evento. Probá de nuevo.");
      setInfo(await details.json() as GuestInfo);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo confirmar la invitación.");
    } finally {
      setBusy(false);
    }
  }

  const eventDate = info?.eventDate
    ? new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${info.eventDate}T12:00:00Z`))
    : "";

  return (
    <main className="guest-page">
      <header className="guest-page-header"><Link href="/" className="guest-brand">Áurela <i>Estudio</i></Link><span><LockKeyhole size={15} aria-hidden="true" /> Portal privado</span></header>
      {loading && <div className="guest-card" role="status">Comprobando tu invitación…</div>}
      {!loading && !info && <section className="guest-card guest-verification">
        <div className="eyebrow"><LockKeyhole size={15} aria-hidden="true" /> ACCESO PARA INVITADOS</div>
        <h1>Tu invitación</h1>
        <p>Ingresá los nombres de los novios, la fecha del evento y el código que recibiste para ver la información.</p>
        <form onSubmit={verify}>
          <label>Nombre de una persona<input name="partnerOne" autoComplete="name" maxLength={100} required /></label>
          <label>Nombre de la otra persona<input name="partnerTwo" autoComplete="name" maxLength={100} required /></label>
          <label>Fecha del evento<input name="eventDate" type="date" required /></label>
          <label>Código de invitados<input name="code" autoComplete="one-time-code" minLength={10} maxLength={11} placeholder="ABCDE-FG234" required /></label>
          {error && <p className="err" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "Verificando…" : "Ingresar al portal"}</button>
        </form>
        <p className="guest-verification-help">Si no tenés el código, pedíselo a los novios o a quien organizó el evento.</p>
      </section>}
      {!loading && info && <div className="guest-details">
        <section className="guest-card guest-event-heading">
          <div className="eyebrow"><span /> INFORMACIÓN DEL EVENTO</div>
          <h1>{info.partnerOne} &amp; {info.partnerTwo}</h1>
          <p>{info.event}</p>
          {eventDate && <div className="guest-date"><CalendarDays size={18} aria-hidden="true" />{eventDate}</div>}
        </section>
        <section className="guest-card guest-info-card">
          <h2>Cómo llegar</h2>
          {info.mapsUrl ? <a className="guest-resource-link" href={info.mapsUrl} target="_blank" rel="noopener noreferrer"><MapPin size={20} aria-hidden="true" /><span><strong>Abrir ubicación en Google Maps</strong><small>Ver el recorrido y las indicaciones</small></span><ExternalLink size={17} aria-hidden="true" /></a> : <p>Los novios todavía no agregaron una ubicación.</p>}
        </section>
        <section className="guest-card guest-info-card">
          <h2>Fotos y videos</h2>
          {info.driveUrl ? <><a className="guest-resource-link" href={info.driveUrl} target="_blank" rel="noopener noreferrer"><Images size={20} aria-hidden="true" /><span><strong>Abrir carpeta de Google Drive</strong><small>Fotos y videos compartidos para el evento</small></span><ExternalLink size={17} aria-hidden="true" /></a><p className="guest-drive-note">El acceso y las descargas dependen de los permisos configurados en Google Drive.</p></> : <p>Los novios todavía no agregaron una carpeta de fotos y videos.</p>}
        </section>
        {(info.contacts.length > 0 || emergencyContacts.length > 0) && <section className="guest-card guest-info-card">
          <h2>Teléfonos importantes</h2>
          {info.contacts.length > 0 && <ul className="guest-phone-list">{info.contacts.map(contact => <li key={contact.id}><span>{contact.label}</span><a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}><Phone size={16} aria-hidden="true" />{contact.phone}</a></li>)}</ul>}
          <details className="guest-emergency">
            <summary><span><Phone size={17} aria-hidden="true" /> Servicios de emergencia</span><span>Ver teléfonos</span></summary>
            <ul className="guest-phone-list">{emergencyContacts.map(contact => <li key={contact.label}><span>{contact.label}</span><a href={`tel:${contact.phone}`}><Phone size={16} aria-hidden="true" />{contact.phone}</a></li>)}</ul>
            <p>En Argentina. Si existe riesgo inmediato, llamá al 911.</p>
          </details>
        </section>}
        <p className="guest-footer-note">Esta página contiene información privada del evento. No reenvíes el código de invitados.</p>
      </div>}
    </main>
  );
}
