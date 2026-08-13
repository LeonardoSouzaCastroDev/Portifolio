import { useCallback, useEffect, useRef, useState } from 'react';
import './ViewportScrollbar.css';

function getScrollMetrics() {
  const documentElement = document.documentElement;
  const body = document.body;
  const viewportHeight = window.innerHeight;
  const documentHeight = Math.max(documentElement.scrollHeight, body?.scrollHeight || 0);
  const maxScroll = Math.max(documentHeight - viewportHeight, 0);

  const scrollTop = Math.max(
    window.scrollY || 0,
    documentElement.scrollTop || 0,
    body?.scrollTop || 0,
  );

  return { documentHeight, maxScroll, scrollTop };
}

function ViewportScrollbar({ visible = true }) {
  const trackRef = useRef(null);
  const dragRef = useRef(null);
  const frameRef = useRef(null);
  const [metrics, setMetrics] = useState(() => getScrollMetrics());
  const [isDragging, setIsDragging] = useState(false);

  const updateMetrics = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setMetrics(getScrollMetrics());
    });
  }, []);

  useEffect(() => {
    if (!visible) return undefined;

    updateMetrics();
    window.addEventListener('scroll', updateMetrics, { passive: true });
    document.addEventListener('scroll', updateMetrics, { passive: true, capture: true });
    window.addEventListener('resize', updateMetrics);

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateMetrics)
      : null;
    resizeObserver?.observe(document.documentElement);
    resizeObserver?.observe(document.body);

    const mutationObserver = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(updateMetrics)
      : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });
    const refreshTimers = [window.setTimeout(updateMetrics, 100), window.setTimeout(updateMetrics, 600)];

    return () => {
      window.removeEventListener('scroll', updateMetrics);
      document.removeEventListener('scroll', updateMetrics, true);
      window.removeEventListener('resize', updateMetrics);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      refreshTimers.forEach(window.clearTimeout);
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    };
  }, [updateMetrics, visible]);

  const scrollToPosition = useCallback((clientY) => {
    const track = trackRef.current;
    if (!track || metrics.maxScroll <= 0) return;

    const { top, height } = track.getBoundingClientRect();
    const thumbHeight = Math.max(2.25 * 16, (window.innerHeight / metrics.documentHeight) * height);
    const travel = Math.max(height - thumbHeight, 1);
    const progress = Math.max(0, Math.min(1, (clientY - top - thumbHeight / 2) / travel));
    window.scrollTo({ top: progress * metrics.maxScroll, behavior: 'auto' });
  }, [metrics.documentHeight, metrics.maxScroll]);

  const handleThumbPointerDown = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();

    const track = trackRef.current;
    if (!track) return;
    const { height } = track.getBoundingClientRect();
    const thumbHeight = Math.max(2.25 * 16, (window.innerHeight / metrics.documentHeight) * height);

    dragRef.current = {
      startY: event.clientY,
      startScroll: metrics.scrollTop,
      travel: Math.max(height - thumbHeight, 1),
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setIsDragging(true);
  }, [metrics.documentHeight, metrics.scrollTop]);

  const handleThumbPointerMove = useCallback((event) => {
    const drag = dragRef.current;
    if (!drag) return;

    const scrollDelta = (event.clientY - drag.startY) * (metrics.maxScroll / drag.travel);
    window.scrollTo({ top: drag.startScroll + scrollDelta, behavior: 'auto' });
  }, [metrics.maxScroll]);

  const stopDragging = useCallback((event) => {
    if (!dragRef.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  if (!visible) return null;

  const trackHeight = trackRef.current?.getBoundingClientRect().height || window.innerHeight;
  const documentHeight = Math.max(metrics.documentHeight, window.innerHeight);
  const maxScroll = Math.max(documentHeight - window.innerHeight, 0);
  const thumbHeight = Math.min(trackHeight, Math.max(2.25 * 16, (window.innerHeight / documentHeight) * trackHeight));
  const travel = Math.max(trackHeight - thumbHeight, 0);
  const thumbTop = maxScroll ? (metrics.scrollTop / maxScroll) * travel : 0;
  const progress = maxScroll ? Math.round((metrics.scrollTop / maxScroll) * 100) : 0;

  return (
    <div
      ref={trackRef}
      className={`viewport-scrollbar${isDragging ? ' is-dragging' : ''}`}
      role="scrollbar"
      aria-label="Progresso da página"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={progress}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) scrollToPosition(event.clientY);
      }}
    >
      <button
        type="button"
        className="viewport-scrollbar__thumb"
        aria-label="Arraste para rolar a página"
        style={{ height: `${thumbHeight}px`, transform: `translateY(${thumbTop}px)` }}
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
      />
    </div>
  );
}

export default ViewportScrollbar;
