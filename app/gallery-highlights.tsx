"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, Pause, Play } from "lucide-react";
import { galleryFileUrl, type GalleryFile } from "./client-gallery";

export function selectHighlights(files: GalleryFile[]) {
  const manual = files.filter(file => file.featured);
  const selected = manual.length ? manual : files;
  const videos = selected.filter(file => file.type.startsWith("video/"));
  const photos = selected.filter(file => file.type.startsWith("image/"));
  return manual.length ? [...videos, ...photos] : [...videos.slice(0, 2), ...photos.slice(0, 6)];
}

function VideoThumbnail({ file }: { file: GalleryFile }) {
  const container = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={container} className="memory-video-thumb" aria-hidden="true">
      {visible && <video src={galleryFileUrl(file) + "#t=0.1"} preload="metadata" muted playsInline />}
      <span className="memory-thumb-play"><Play size={16} fill="currentColor" /></span>
    </span>
  );
}

export default function GalleryHighlights({ files, suspended, onOpenPhoto }: {
  files: GalleryFile[];
  suspended: boolean;
  onOpenPhoto: (photo: GalleryFile) => void;
}) {
  const [index, setIndex] = useState(0);
  const [automatic, setAutomatic] = useState(false);
  const [failedId, setFailedId] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const stripRef = useRef<HTMLUListElement>(null);
  const active = files[index];
  const multiple = files.length > 1;
  const isVideo = active.type.startsWith("video/");
  const failed = failedId === active.id;
  const playing = automatic && !suspended;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduced = () => setAutomatic(!motion.matches);
    const frame = window.requestAnimationFrame(reduced);
    motion.addEventListener("change", reduced);
    return () => { window.cancelAnimationFrame(frame); motion.removeEventListener("change", reduced); };
  }, []);

  const move = useCallback((step: number) => {
    setFailedId("");
    setIndex(current => (current + step + files.length) % files.length);
  }, [files.length]);

  function select(next: number) {
    setFailedId("");
    setIndex(next);
  }

  useEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.children[index];
    if (!strip || !selected) return;
    const viewport = strip.getBoundingClientRect();
    const thumb = selected.getBoundingClientRect();
    if (thumb.left < viewport.left) strip.scrollBy({ left: thumb.left - viewport.left });
    else if (thumb.right > viewport.right) strip.scrollBy({ left: thumb.right - viewport.right });
  }, [index]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) void video.play().catch(() => {});
    else video.pause();
  }, [active.id, playing]);

  useEffect(() => {
    if (!playing || !multiple || (isVideo && !failed)) return;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => move(1), 5000);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [active.id, failed, isVideo, move, multiple, playing]);

  return (
    <section className="memory-carousel" aria-label="Recuerdos destacados">
      <div className="memory-stage">
        {failed ? (
          <div className="memory-unavailable" role="status">Este recuerdo no se pudo abrir.</div>
        ) : isVideo ? (
          <video
            className="gallery-player"
            key={active.id}
            ref={videoRef}
            src={galleryFileUrl(active)}
            aria-label={"Reproducir " + active.name}
            controls
            muted
            playsInline
            preload="metadata"
            onEnded={() => { if (playing && multiple) move(1); }}
            onError={() => setFailedId(active.id)}
          />
        ) : (
          <button className="memory-photo" type="button" aria-label={"Ampliar " + active.name} onClick={() => onOpenPhoto(active)}>
            <img src={galleryFileUrl(active)} alt="" onError={() => setFailedId(active.id)} />
            <span aria-hidden="true"><Expand size={18} /></span>
          </button>
        )}
      </div>
      <ul className="memory-strip" ref={stripRef} aria-label="Miniaturas de recuerdos">
        {files.map((file, position) => {
          const video = file.type.startsWith("video/");
          return (
            <li key={file.id}>
              <button
                className="memory-thumb"
                type="button"
                aria-current={position === index ? "true" : undefined}
                aria-label={`Ver ${video ? "video" : "foto"} ${file.name}`}
                onClick={() => select(position)}
              >
                {video ? <VideoThumbnail file={file} /> : <img src={galleryFileUrl(file)} alt="" loading="lazy" decoding="async" />}
              </button>
            </li>
          );
        })}
      </ul>
      {multiple && (
        <div className="memory-controls">
          <button className="gallery-action" type="button" aria-label="Recuerdo anterior" onClick={() => move(-1)}><ChevronLeft size={21} aria-hidden="true" /></button>
          <div className="memory-status">
            <span aria-live={playing ? "off" : "polite"}>{index + 1} de {files.length}</span>
            <button
              className="gallery-action"
              type="button"
              aria-label={automatic ? "Pausar carrusel" : "Reanudar carrusel"}
              onClick={() => setAutomatic(value => !value)}
            >
              {automatic ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            </button>
          </div>
          <button className="gallery-action" type="button" aria-label="Recuerdo siguiente" onClick={() => move(1)}><ChevronRight size={21} aria-hidden="true" /></button>
        </div>
      )}
    </section>
  );
}
