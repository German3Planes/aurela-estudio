"use client";

import { useState, type FormEvent } from "react";
import { Copy, ExternalLink, Link2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import type { ClientProfile, GuestContact } from "../lib/client-profile";

type Props = { profile: ClientProfile | null | undefined };
type ApiResult = { error?: string; guestSlug?: string; hasGuestCode?: boolean; code?: string };

export default function EventPortalManager({ profile }: Props) {
  const [partnerOne, setPartnerOne] = useState(profile?.partnerOne || "");
  const [partnerTwo, setPartnerTwo] = useState(profile?.partnerTwo || "");
  const [eventDate, setEventDate] = useState(profile?.eventDate || "");
  const [mapsUrl, setMapsUrl] = useState(profile?.mapsUrl || "");
  const [driveUrl, setDriveUrl] = useState(profile?.driveUrl || "");
  const [contacts, setContacts] = useState<GuestContact[]>(profile?.contacts || []);
  const [guestSlug, setGuestSlug] = useState(profile?.guestSlug || "");
  const [hasGuestCode, setHasGuestCode] = useState(Boolean(profile?.hasGuestCode));
  const [code, setCode] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const markDirty = () => { setDirty(true); setCode(""); setMessage(""); };
  async function request(path: string, body?: unknown): Promise<ApiResult> {
    const response = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const result = await response.json() as ApiResult;
    if (!response.ok) throw new Error(result.error || "No se pudo guardar el cambio.");
    return result;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await request("evento/configuracion", { partnerOne, partnerTwo, eventDate, mapsUrl, driveUrl, contacts });
      setGuestSlug(result.guestSlug || guestSlug);
      setHasGuestCode(Boolean(result.hasGuestCode));
      setDirty(false);
      setMessage(result.hasGuestCode ? "Datos guardados. El código de invitados sigue activo." : "Datos guardados. Si cambiaste los nombres o la fecha, generá un código nuevo para tus invitados.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el evento.");
    } finally {
      setBusy(false);
    }
  }

  async function createCode() {
    setBusy(true);
    setMessage("");
    try {
      const result = await request("evento/codigo");
      setCode(result.code || "");
      setGuestSlug(result.guestSlug || guestSlug);
      setHasGuestCode(Boolean(result.hasGuestCode));
      setMessage("Código listo. Copialo ahora y compartilo por separado del enlace.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo crear el código.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`${label} copiado.`);
    } catch {
      setMessage("El navegador no permitió copiar. Seleccioná el texto y copialo manualmente.");
    }
  }

  const guestLink = guestSlug && typeof window !== "undefined" ? `${window.location.origin}/invitados/${guestSlug}` : "";

  return (
    <section className="guest-manager" aria-labelledby="guest-manager-title">
      <div className="guest-manager-heading">
        <div><div className="eyebrow"><Link2 size={15} aria-hidden="true" /> PARA TUS INVITADOS</div>
          <h2 id="guest-manager-title">Portal del evento</h2>
          <p>Prepará la información que van a encontrar tus invitados al ingresar.</p>
        </div>
      </div>
      <form className="guest-event-form" onSubmit={save}>
        <div className="guest-fields two-columns">
          <label>Nombre de una persona<input required maxLength={100} autoComplete="name" value={partnerOne} onChange={event => { markDirty(); setPartnerOne(event.target.value); }} placeholder="Ej.: Martina" /></label>
          <label>Nombre de la otra persona<input required maxLength={100} autoComplete="name" value={partnerTwo} onChange={event => { markDirty(); setPartnerTwo(event.target.value); }} placeholder="Ej.: Lucas" /></label>
          <label>Fecha del evento<input required type="date" value={eventDate} onChange={event => { markDirty(); setEventDate(event.target.value); }} /></label>
          <label>Enlace de Google Maps<input type="url" inputMode="url" maxLength={500} value={mapsUrl} onChange={event => { markDirty(); setMapsUrl(event.target.value); }} placeholder="https://maps.app.goo.gl/…" /></label>
        </div>
        <label className="guest-drive-field">Carpeta de fotos y videos en Google Drive<input type="url" inputMode="url" maxLength={500} value={driveUrl} onChange={event => { markDirty(); setDriveUrl(event.target.value); }} placeholder="https://drive.google.com/drive/folders/…" /><span>Compartí una carpeta de Drive. Google administra sus permisos: cualquier persona a quien Drive permita acceder podrá ver su contenido si recibe el enlace.</span></label>
        <div className="guest-contacts-editor">
          <div className="guest-section-title"><div><h3>Teléfonos importantes</h3><p>Agregá hasta 12 contactos propios del evento.</p></div>
            <button type="button" className="secondary-action" disabled={contacts.length >= 12} onClick={() => { markDirty(); setContacts(current => [...current, { id: crypto.randomUUID(), label: "", phone: "" }]); }}><Plus size={16} aria-hidden="true" /> Agregar</button>
          </div>
          {contacts.length === 0 && <p className="guest-hint">Todavía no agregaste contactos propios.</p>}
          {contacts.map((contact, index) => <div className="contact-edit-row" key={contact.id}>
            <label>Nombre<input required maxLength={80} value={contact.label} onChange={event => { markDirty(); setContacts(current => current.map(item => item.id === contact.id ? { ...item, label: event.target.value } : item)); }} placeholder="Ej.: Anfitrión" /></label>
            <label>Teléfono<input required type="tel" maxLength={32} value={contact.phone} onChange={event => { markDirty(); setContacts(current => current.map(item => item.id === contact.id ? { ...item, phone: event.target.value } : item)); }} placeholder="+54 264 …" /></label>
            <button className="icon-action" type="button" aria-label={`Quitar contacto ${index + 1}`} onClick={() => { markDirty(); setContacts(current => current.filter(item => item.id !== contact.id)); }}><Trash2 size={18} aria-hidden="true" /></button>
          </div>)}
        </div>
        <button className="primary guest-save" disabled={busy}><Save size={17} aria-hidden="true" />{busy ? "Guardando…" : "Guardar datos del evento"}</button>
      </form>

      <div className="guest-share" aria-labelledby="guest-share-title">
        <h3 id="guest-share-title">Compartir con los invitados</h3>
        <p>El enlace abre el portal. El código se envía por separado y se solicita junto con los nombres y la fecha para confirmar el evento.</p>
        {guestLink ? <div className="share-link-row"><a href={guestLink} target="_blank" rel="noreferrer"><span>{guestLink}</span><ExternalLink size={16} aria-hidden="true" /></a><button type="button" className="secondary-action" onClick={() => copy(guestLink, "Enlace")}><Copy size={16} aria-hidden="true" /> Copiar enlace</button></div> : <p className="guest-hint">Guardá los nombres y la fecha para crear el enlace del portal.</p>}
        {code ? <div className="guest-code-ready"><span><strong>Código de invitados</strong><code>{code}</code></span><button type="button" className="secondary-action" onClick={() => copy(code, "Código")}><Copy size={16} aria-hidden="true" /> Copiar código</button></div>
          : <div className="guest-code-ready"><span><strong>{hasGuestCode ? "Ya hay un código activo" : "Todavía no hay un código activo"}</strong><small>{hasGuestCode ? "Por seguridad no vuelve a mostrarse después de crearlo. Si no lo guardaste, generá otro." : "Se mostrará una sola vez al generarlo."}</small></span>
            <button type="button" className="secondary-action" disabled={busy || dirty || !eventDate || !partnerOne.trim() || !partnerTwo.trim()} onClick={createCode}><RefreshCw size={16} aria-hidden="true" />{busy ? "Preparando…" : hasGuestCode ? "Generar otro código" : "Crear código"}</button>
          </div>}
        {dirty && <p className="guest-hint">Guardá los cambios del evento antes de crear o reemplazar el código.</p>}
        {message && <p className="guest-message" role="status">{message}</p>}
      </div>
    </section>
  );
}
