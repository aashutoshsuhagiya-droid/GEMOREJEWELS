"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { imageNeedsUnoptimized } from "@/lib/site-images";

// Each tile's video is the site video "home.video.<n>" (Admin → Site videos) and its poster the site image with the
// same key (Admin → Site images), both passed in by the page in the order of this list. While a tile has no video,
// it shows its poster with a muted "Coming soon" badge — no dead click.
type GalleryVideo = {
  id: string;
  title?: string;
};

const galleryVideos: GalleryVideo[] = [
  { id: "vg-1", title: "The engagement ring film" },
  { id: "vg-2", title: "Fine jewellery in motion" },
  { id: "vg-3", title: "Loose diamonds, up close" },
  { id: "vg-4", title: "The atelier" },
  { id: "vg-5", title: "In the showroom" }
];

export function VideoGallery({ posters, videos }: { posters: string[]; videos: string[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const pitch = useCallback(() => {
    const tiles = Array.from(trackRef.current?.querySelectorAll<HTMLElement>(".video-tile") ?? []);
    if (tiles.length >= 2) return tiles[1].offsetLeft - tiles[0].offsetLeft;
    const tile = tiles[0];
    return tile ? tile.offsetWidth + 18 : 0;
  }, []);

  const syncArrows = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 2);
    setCanNext(track.scrollLeft < track.scrollWidth - track.clientWidth - 2);
  }, []);

  const stepBy = useCallback(
    (direction: 1 | -1) => {
      const track = trackRef.current;
      if (!track) return;
      const p = pitch();
      if (direction === 1) {
        if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 4) return;
        track.scrollBy({ left: p, behavior: "smooth" });
      } else {
        if (track.scrollLeft <= 2) return;
        track.scrollBy({ left: -p, behavior: "smooth" });
      }
      window.setTimeout(syncArrows, 480);
    },
    [pitch, syncArrows]
  );

  useEffect(() => {
    syncArrows();
    window.addEventListener("resize", syncArrows);
    const settle = () => requestAnimationFrame(syncArrows);
    document.fonts?.ready?.then(settle);
    window.addEventListener("load", settle);
    return () => {
      window.removeEventListener("resize", syncArrows);
      window.removeEventListener("load", settle);
    };
  }, [syncArrows]);

  const onScroll = () => syncArrows();
  const togglePlay = (id: string) => setPlayingId(current => (current === id ? null : id));

  return (
    <section className="section video-gallery">
      <div className="shell">
        <div className="video-scroll-hint" aria-hidden="true">Scroll to explore</div>
        <div className="video-viewport">
          <div className="video-carousel" ref={trackRef} onScroll={onScroll}>
            {galleryVideos.map((video, index) => {
              const poster = posters[index] ?? "";
              const src = videos[index] ?? "";
              const active = playingId === video.id;
              const playable = Boolean(src);
              return (
                <article className="video-tile" key={video.id}>
                  <div className="video-tile-media">
                    {active && src ? (
                      <video
                        src={src}
                        poster={poster || undefined}
                        controls
                        autoPlay
                        playsInline
                        preload="none"
                        aria-label={video.title ?? "Jewellery video"}
                      />
                    ) : poster ? (
                      <Image
                        src={poster}
                        alt={video.title ?? "Jewellery video"}
                        fill
                        sizes="(max-width: 900px) 80vw, 200px"
                        loading="lazy"
                        unoptimized={imageNeedsUnoptimized(poster)}
                      />
                    ) : null}
                    {playable ? (
                      <button
                        type="button"
                        className="video-play-badge"
                        onClick={() => togglePlay(video.id)}
                        aria-label={active ? `Pause ${video.title ?? "video"}` : `Play ${video.title ?? "video"}`}
                      >
                        {active ? "❚❚" : "▷"}
                      </button>
                    ) : (
                      <span className="video-play-badge video-play-badge--inactive" aria-hidden="true">
                        <span className="video-play-glyph">▷</span>
                        <span className="video-play-caption">Coming soon</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {/* Arrows only when the row is wider than the page; while every tile fits
              (and the row is centred) there is nothing to scroll to. */}
          {canPrev || canNext ? (
            <>
              <button className="video-arrow video-arrow--prev" onClick={() => stepBy(-1)} disabled={!canPrev} aria-label="Previous video">
                <span aria-hidden="true">‹</span>
              </button>
              <button className="video-arrow video-arrow--next" onClick={() => stepBy(1)} disabled={!canNext} aria-label="Next video">
                <span aria-hidden="true">›</span>
              </button>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
