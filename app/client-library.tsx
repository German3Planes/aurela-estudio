"use client";

import { useState } from "react";
import { CalendarDays, ChevronDown, Folder, LockKeyhole, LogOut } from "lucide-react";
import ClientGallery, { type GalleryFile } from "./client-gallery";
import GalleryHighlights, { selectHighlights } from "./gallery-highlights";
import { greetings, type ClientProfile } from "../lib/client-profile";
import EventPortalManager from "./event-portal-manager";

type Album = { id: string; title: string; expires: number };
export type ClientLibraryData = { albums: Album[]; files: GalleryFile[]; profile?: ClientProfile | null };

const formatDate = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/San_Juan" });

function GalleryFolder({ album, files, onOpenPhoto }: {
  album: Album;
  files: GalleryFile[];
  onOpenPhoto: (photo: GalleryFile) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="gallery-folder" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <Folder size={26} aria-hidden="true" className="gallery-folder-icon" />
        <span className="gallery-folder-info">
          <strong>{album.title}</strong>
          <span><CalendarDays size={14} aria-hidden="true" /> Disponible hasta el {formatDate.format(album.expires)}</span>
        </span>
        <ChevronDown size={20} aria-hidden="true" className="gallery-folder-chevron" />
      </summary>
      {open && <div className="gallery-folder-content"><ClientGallery files={files} onOpenPhoto={onOpenPhoto} /></div>}
    </details>
  );
}

export default function ClientLibrary({ data, suspended, onOpenPhoto, onLogout }: {
  data: ClientLibraryData;
  suspended: boolean;
  onOpenPhoto: (photo: GalleryFile) => void;
  onLogout: () => void;
}) {
  const { albums, files, profile } = data;
  const heading = [greetings[profile?.greeting ?? "neutral"], profile?.displayName].filter(Boolean).join(", ");
  const highlights = selectHighlights(files);
  const filesByAlbum = new Map<string, GalleryFile[]>();
  for (const file of files) {
    const albumFiles = filesByAlbum.get(file.album);
    if (albumFiles) albumFiles.push(file);
    else filesByAlbum.set(file.album, [file]);
  }
  return (
    <main className="inside client-library" id="biblioteca">
      <div className="eyebrow"><LockKeyhole size={15} aria-hidden="true" /> PORTAL DE CLIENTES</div>
      <div className="titlerow client-welcome">
        <h1>{heading}</h1>
        <button className="help" onClick={onLogout}><LogOut size={16} aria-hidden="true" /> Salir</button>
      </div>
      {profile?.event && <p className="client-event">{profile.event}</p>}
      {highlights.length > 0 && (
        <>
          <p className="client-intro">Te mostramos algunos recuerdos especiales de tu evento.</p>
          <GalleryHighlights files={highlights} suspended={suspended} onOpenPhoto={onOpenPhoto} />
        </>
      )}

      <section className="client-folders" aria-labelledby="client-folders-heading">
        <h2 id="client-folders-heading">Mis galerías</h2>
        {albums.length === 0 && <p>Todavía no tenés galerías vigentes. Consultá al estudio por tu entrega.</p>}
        {albums.map(album => (
          <GalleryFolder key={album.id} album={album} files={filesByAlbum.get(album.id) ?? []} onOpenPhoto={onOpenPhoto} />
        ))}
      </section>
      <EventPortalManager profile={profile} />
    </main>
  );
}
