"use client";

import { useEffect, useState } from "react";
import GoogleAnalytics from "./analytics";

const consentKey = "aurela-metricool-consent";
const googleConsentKey = "aurela-google-analytics-consent";
const trackerUrl = "https://tracker.metricool.com/resources/be.js";

declare global {
  interface Window {
    beTracker?: { t: (options: { hash: string }) => void };
    __aurelaMetricoolLoading?: Promise<void>;
    __aurelaMetricoolTracked?: boolean;
  }
}

function safePublicPage() {
  if (window.location.pathname !== "/" || window.location.search || window.location.hash) return false;
  if (!document.referrer) return true;

  try {
    const referrer = new URL(document.referrer);
    return referrer.origin === window.location.origin
      && referrer.pathname === "/"
      && !referrer.search
      && !referrer.hash;
  } catch {
    return false;
  }
}

function startTracker() {
  if (!safePublicPage() || window.__aurelaMetricoolTracked) return;

  window.__aurelaMetricoolLoading ??= new Promise((resolve, reject) => {
    if (window.beTracker) {
      resolve();
      return;
    }

    const existing = Array.from(document.scripts).find(script => script.src === trackerUrl);
    const script = existing ?? document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Metricool no está disponible.")), { once: true });
    if (!existing) {
      script.src = trackerUrl;
      document.head.appendChild(script);
    }
  });

  void window.__aurelaMetricoolLoading.then(() => {
    if (window.beTracker && !window.__aurelaMetricoolTracked) {
      window.beTracker.t({ hash: "fc34378b972711a28fc9ebbb7cf369d3" });
      window.__aurelaMetricoolTracked = true;
    }
  }).catch(() => {});
}

export default function MetricoolConsent() {
  const [metricoolChoice, setMetricoolChoice] = useState<"accepted" | "rejected" | null>(null);
  const [googleChoice, setGoogleChoice] = useState<"accepted" | "rejected" | null>(null);
  const [draftMetricool, setDraftMetricool] = useState(false);
  const [draftGoogle, setDraftGoogle] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      let savedMetricool: string | null = null;
      let savedGoogle: string | null = null;
      try {
        savedMetricool = window.localStorage.getItem(consentKey);
        savedGoogle = window.localStorage.getItem(googleConsentKey);
      } catch {
        // Consent still works for this page view when storage is unavailable.
      }

      const metricool = savedMetricool === "accepted" || savedMetricool === "rejected" ? savedMetricool : null;
      const google = savedGoogle === "accepted" || savedGoogle === "rejected" ? savedGoogle : null;
      setMetricoolChoice(metricool);
      setGoogleChoice(google);
      setDraftMetricool(metricool === "accepted");
      setDraftGoogle(google === "accepted");
      setOpen(metricool === null || google === null);
      if (metricool === "accepted") startTracker();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function savePreferences(metricool: boolean, google: boolean) {
    const metricoolValue = metricool ? "accepted" : "rejected";
    const googleValue = google ? "accepted" : "rejected";
    try {
      window.localStorage.setItem(consentKey, metricoolValue);
      window.localStorage.setItem(googleConsentKey, googleValue);
    } catch {
      // Keep the choice for this page view if browser storage is unavailable.
    }
    setMetricoolChoice(metricoolValue);
    setGoogleChoice(googleValue);
    setDraftMetricool(metricool);
    setDraftGoogle(google);
    setOpen(false);
    if (metricool) startTracker();
  }

  return <>
    {!open && <button type="button" className="analytics-control" onClick={() => setOpen(true)}>
      Privacidad y estadísticas
    </button>}
    {open && <section className="analytics-consent" role="region" aria-labelledby="analytics-title" aria-describedby="analytics-description">
      <div className="analytics-copy">
        <h2 id="analytics-title">Estadísticas de visitas</h2>
        <p id="analytics-description">
          Elegí por separado si autorizás a Metricool y a Google Analytics a medir visitas en esta portada pública. La medición no se activa en accesos, paneles ni galerías privadas. No enviamos a Google datos de formularios, nombres, DNI, teléfonos, correos ni identificadores de enlaces. Metricool indica que consulta momentáneamente la IP para ubicar la visita, pero no la almacena ni asigna identificadores persistentes.
        </p>
        <p className="analytics-links">
          <a href="https://help.metricool.com/use-of-cookies-in-metricool-v5dg7" target="_blank" rel="noreferrer">Cómo funciona el tracker</a>
          <a href="https://metricool.com/privacy-policy/" target="_blank" rel="noreferrer">Privacidad de Metricool</a>
        </p>
        <div className="analytics-options">
          <label><input type="checkbox" checked={draftMetricool} onChange={event => setDraftMetricool(event.currentTarget.checked)} /> Metricool</label>
          <label><input type="checkbox" checked={draftGoogle} onChange={event => setDraftGoogle(event.currentTarget.checked)} /> Google Analytics 4</label>
        </div>
      </div>
      <div className="analytics-actions">
        {(metricoolChoice !== null || googleChoice !== null) && <button type="button" className="analytics-secondary" onClick={() => setOpen(false)}>Cerrar</button>}
        <button type="button" className="analytics-secondary" onClick={() => savePreferences(false, false)}>Rechazar todas</button>
        <button type="button" className="analytics-secondary" onClick={() => savePreferences(draftMetricool, draftGoogle)}>Guardar preferencias</button>
        <button type="button" className="analytics-accept" onClick={() => savePreferences(true, true)}>Aceptar todas</button>
      </div>
    </section>}
    <GoogleAnalytics enabled={googleChoice === "accepted"} />
  </>;
}
