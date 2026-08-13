import { useCallback, useLayoutEffect, useRef } from 'react';
import './ScrollExpand.css';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

function ScrollExpand({
  src = '',
  alt = '',
  title = '',
  scrollHint = '',
  startWidth = 42,
  startHeight = 58,
  startRadius = 24,
  endRadius = 0,
  mediaZoom = 1.35,
  smoothing = 0.1,
  overlayScrim = 0.45,
  mediaContent = null,
  controlled = false,
  expanded = false,
  origin = null,
  onAnimationComplete,
  children,
  className = '',
  style,
}) {
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const frameRef = useRef(null);
  const mediaRef = useRef(null);
  const titleRef = useRef(null);
  const overlayRef = useRef(null);
  const scrimRef = useRef(null);
  const hintRef = useRef(null);
  const progressRef = useRef(0);

  const applyProgress = useCallback((progress) => {
    const frame = frameRef.current;
    const media = mediaRef.current;
    if (!frame || !media) return;
    const eased = smoothstep(0, 1, progress);
    const width = startWidth + (100 - startWidth) * eased;
    const height = startHeight + (100 - startHeight) * eased;
    const originX = origin?.x ?? 50;
    const originY = origin?.y ?? 50;
    const centerX = originX + (50 - originX) * eased;
    const centerY = originY + (50 - originY) * eased;
    const insetX = Math.max(0, centerX - width / 2);
    const insetRight = Math.max(0, 100 - centerX - width / 2);
    const insetY = Math.max(0, centerY - height / 2);
    const insetBottom = Math.max(0, 100 - centerY - height / 2);
    const radius = startRadius + (endRadius - startRadius) * eased;
    frame.style.clipPath = `inset(${insetY}% ${insetRight}% ${insetBottom}% ${insetX}% round ${radius}px)`;
    media.style.transform = `scale(${mediaZoom + (1 - mediaZoom) * eased})`;
    if (scrimRef.current) scrimRef.current.style.opacity = `${overlayScrim * eased}`;
    if (titleRef.current) {
      const out = smoothstep(0.4, 0.88, progress);
      titleRef.current.style.opacity = `${1 - out}`;
      titleRef.current.style.transform = `translate3d(0, ${-28 * out}px, 0) scale(${1 + 0.06 * out})`;
    }
    if (hintRef.current) {
      const gone = smoothstep(0, 0.12, progress);
      hintRef.current.style.opacity = `${1 - gone}`;
      hintRef.current.style.transform = `translate3d(0, ${8 * gone}px, 0)`;
    }
    if (overlayRef.current) {
      const incoming = smoothstep(0.68, 1, progress);
      overlayRef.current.style.opacity = `${incoming}`;
      overlayRef.current.style.transform = `translate3d(0, ${18 * (1 - incoming)}px, 0)`;
    }
  }, [endRadius, mediaZoom, origin, overlayScrim, startHeight, startRadius, startWidth]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return undefined;
    const resize = () => {
      const height = root.clientHeight || window.innerHeight;
      stage.style.height = `${height}px`;
      applyProgress(progressRef.current);
    };
    resize();
    window.addEventListener('resize', resize);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(root);
    return () => { window.removeEventListener('resize', resize); observer?.disconnect(); };
  }, [applyProgress]);

  useLayoutEffect(() => {
    if (!controlled) return undefined;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = expanded ? 1 : 0;
    const start = progressRef.current;
    if (reduceMotion) {
      progressRef.current = target;
      applyProgress(target);
      onAnimationComplete?.(target);
      return undefined;
    }
    let frame = 0;
    let startedAt = performance.now();
    const duration = 900;
    const tick = (now) => {
      const elapsed = clamp((now - startedAt) / duration, 0, 1);
      const eased = elapsed * (2 - elapsed);
      const progress = start + (target - start) * eased;
      progressRef.current = progress;
      applyProgress(progress);
      if (elapsed < 1) frame = requestAnimationFrame(tick);
      else onAnimationComplete?.(target);
    };
    applyProgress(start);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [applyProgress, controlled, expanded, onAnimationComplete]);

  return (
    <div ref={rootRef} className={`scroll-expand scroll-expand--controlled ${className}`.trim()} style={style}>
      <div ref={stageRef} className="scroll-expand__stage">
        <div ref={frameRef} className="scroll-expand__frame">
          {mediaContent ? <div ref={mediaRef} className="scroll-expand__media-content">{mediaContent}</div> : <img ref={mediaRef} className="scroll-expand__media" src={src} alt={alt} draggable={false} />}
          <div ref={scrimRef} className="scroll-expand__scrim" />
          {children ? <div ref={overlayRef} className="scroll-expand__overlay">{children}</div> : null}
        </div>
        {title ? <div ref={titleRef} className="scroll-expand__title">{title}</div> : null}
        {scrollHint ? <div ref={hintRef} className="scroll-expand__hint">{scrollHint}</div> : null}
      </div>
    </div>
  );
}

export default ScrollExpand;
