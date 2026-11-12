export function carouselPosition(scrollLeft: number, viewport: number, contentWidth: number, step: number, count: number) {
  const end = Math.max(0, contentWidth - viewport);
  const offset = Math.max(0, Math.min(scrollLeft, end));
  return {
    index: count ? Math.min(count - 1, Math.max(0, Math.round(offset / Math.max(1, step)))) : 0,
    atStart: offset <= 2,
    atEnd: end - offset <= 2,
  };
}
