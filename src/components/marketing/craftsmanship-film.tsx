"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { imageNeedsUnoptimized } from "@/lib/site-images";

// The Our Craftsmanship film (Admin → Site videos). It is halfway down the homepage, so nothing of it is downloaded
// until at least half of it is on screen: then it plays without sound, on a loop, and it pauses when it leaves.
// A visitor who asks for reduced motion gets the cover photo with the controls, and the film starts only on Play.
export function CraftsmanshipFilm({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || failed) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && entry.intersectionRatio >= .5) void video.play().catch(() => undefined);
      else video.pause();
    }, { threshold: [0, .5] });
    observer.observe(video);
    return () => observer.disconnect();
  }, [failed]);

  // A film that cannot be played leaves the cover photo, as the section shows it without a film.
  if (failed) return <div className="showroom-video-fallback">{poster ? <Image src={poster} alt={alt} width={1000} height={650} unoptimized={imageNeedsUnoptimized(poster)}/> : null}</div>;

  return <video ref={videoRef} className="showroom-video" src={src} poster={poster || undefined} muted loop playsInline controls preload="none" aria-label="Our production film" onError={() => setFailed(true)}/>;
}
