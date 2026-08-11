import { useEffect, useRef } from 'react';
import './DotField.css';

function DotField({ dotRadius = 1.5, dotSpacing = 14, bulgeStrength = 67, glowRadius = 160, sparkle = false, waveAmplitude = 0, className = '' }) {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: -1000, y: -1000, targetX: -1000, targetY: -1000 });

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d', { alpha: true });
    let frame = 0;
    let width = 0; let height = 0; let dpr = 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = rect.width; height = rect.height;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const move = (event) => {
      pointerRef.current.targetX = event.clientX;
      pointerRef.current.targetY = event.clientY;
    };
    const leave = () => { pointerRef.current.targetX = -1000; pointerRef.current.targetY = -1000; };
    const draw = (time) => {
      const pointer = pointerRef.current;
      pointer.x += (pointer.targetX - pointer.x) * .08;
      pointer.y += (pointer.targetY - pointer.y) * .08;
      context.clearRect(0, 0, width, height);
      const spacing = width < 700 ? Math.max(18, dotSpacing + 4) : dotSpacing;
      const radius = width < 700 ? Math.max(1, dotRadius * .85) : dotRadius;
      for (let y = -spacing; y < height + spacing; y += spacing) {
        for (let x = -spacing; x < width + spacing; x += spacing) {
          const distance = Math.hypot(x - pointer.x, y - pointer.y);
          const influence = Math.max(0, 1 - distance / glowRadius);
          const eased = influence * influence;
          const wave = waveAmplitude ? Math.sin(time * .0008 + x * .02 + y * .015) * waveAmplitude * eased : 0;
          const alpha = .08 + eased * .24 + (sparkle ? Math.max(0, Math.sin(time * .002 + x + y)) * .03 : 0);
          context.beginPath();
          context.fillStyle = `rgba(215,255,101,${alpha})`;
          context.arc(x, y + wave, radius + eased * (bulgeStrength / 45), 0, Math.PI * 2);
          context.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };
    resize(); window.addEventListener('resize', resize); window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerleave', leave);
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); window.removeEventListener('pointermove', move); window.removeEventListener('pointerleave', leave); };
  }, [bulgeStrength, dotRadius, dotSpacing, glowRadius, sparkle, waveAmplitude]);

  return <canvas ref={canvasRef} className={`dot-field ${className}`} aria-hidden="true" />;
}

export default DotField;
