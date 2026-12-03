"use client";

import { useEffect, useState, type FormEvent } from "react";

import type { ClientProfile } from "../../lib/client-profile";

type Client = { dni: string } & { [Field in keyof ClientProfile]: ClientProfile[Field] | null };

const endpoint = "/api/estudio/clientes";

export default function Clients({ onChange, selected, select, locked, active }: { onChange: () => Promise<void>, selected: string, select: (dni: string) => void, locked: boolean, active: Set<string> }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const current = clients.find(client => client.dni === selected);

  async function refresh() {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo cargar la lista de clientes.");
    setClients(await response.json());
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { refresh().catch(error => setStatus(error.message)); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function change(action: "save" | "delete", dni: string, fields: Record<string, FormDataEntryValue> = {}) {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, action, dni, previous: selected }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error);
      select(action === "delete" ? "" : dni.replace(/\./g, ""));
      setEditing(false);
      setStatus(action === "delete" ? "Cliente eliminado y galerías desactivadas." : "Cliente guardado.");
      await Promise.all([refresh(), onChange()]);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "No se pudo completar la operación.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void change("save", String(data.get("dni")), Object.fromEntries(data));

  }

  return (
    <section className="manage">
      <h2>Clientes</h2>
      <button className="primary" disabled={busy || locked} onClick={() => {select(""); setEditing(true); setStatus("");}}>Nuevo usuario</button>
      {["Activos", "Vencidos o sin galería"].map((group,index) => {
        const rows = clients.filter(c => active.has(c.dni) === (index === 0));
        return <section key={group}><h3>{group} ({rows.length})</h3>{rows.map(c => <button key={c.dni} aria-pressed={selected===c.dni} disabled={busy || locked} onClick={() => { select(c.dni);setEditing(false);setStatus(""); }}>{c.displayName ? c.displayName + " · " : ""}{c.dni}</button>)}</section>;
      })}
      {selected && !editing && <button disabled={locked || busy} onClick={() => setEditing(true)}>Editar usuario</button>}
      {editing && <form key={selected} onSubmit={save}>
        <label>DNI<input name="dni" inputMode="numeric" pattern="[0-9.]{7,10}" defaultValue={selected} required /></label>
        <label>Nombre del cliente
          <input name="displayName" autoComplete="off" defaultValue={current?.displayName ?? ""} maxLength={100} required={!selected || !!current?.displayName} />
        </label>
        <label>Saludo
          <select name="greeting" defaultValue={current?.greeting ?? "neutral"}>
            <option value="neutral">Te damos la bienvenida</option>
            <option value="feminine">Bienvenida</option>
            <option value="masculine">Bienvenido</option>
          </select>
        </label>
        <label>Motivo de contratación
          <input name="event" defaultValue={current?.event ?? ""} maxLength={150} placeholder="Por ejemplo, Casamiento de Ana y Leo" required={!selected} />
        </label>
        <label>{selected ? "Nueva contraseña (opcional)" : "Contraseña"}
          <input name="password" type="password" minLength={10} maxLength={160} required={!selected} autoComplete="new-password" />
        </label>
        <button className="primary" disabled={busy || locked}>Guardar cliente</button>
      </form>}
      {selected && <button className="help" disabled={busy || locked} onClick={() => {
        if (window.confirm("¿Eliminar este cliente? Perderá acceso inmediatamente y se borrarán los archivos de sus galerías en la próxima limpieza.")) {
          void change("delete", selected);
        }
      }}>Eliminar cliente</button>}
      <div role="status">{status}</div>
    </section>
  );
}
