import { useCallback, useEffect, useRef } from 'react';
import './BorderGlow.css';

function parseHSL(value) {
  const match = String(value).match(/([\d.]+)\s*([\d.]+)%?\s*([\d.]+)%?/);
  if (!match) return { h: 40, s: 80, l: 80 };
  return { h: Number(match[1]), s: Number(match[2]), l: Number(match[3]) };
}

function buildGlowVars(glowColor, intensity) {
  const { h, s, l } = parseHSL(glowColor);
  const opacities = [100, 60, 50, 40, 30, 20, 10];
  const suffixes = ['', '-60', '-50', '-40', '-30', '-20', '-10'];
  return Object.fromEntries(opacities.map((opacity, index) => [
    `--glow-color${suffixes[index]}`,
    `hsl(${h}deg ${s}% ${l}% / ${Math.min(opacity * intensity, 100)}%)`,
  ]));
}

const GRADIENT_POSITIONS = ['80% 55%', '69% 34%', '8% 6%', '41% 38%', '86% 85%', '82% 18%', '51% 4%'];
const GRADIENT_KEYS = ['--gradient-one', '--gradient-two', '--gradient-three', '--gradient-four', '--gradient-five', '--gradient-six', '--gradient-seven'];
const COLOR_MAP = [0, 1, 2, 0, 1, 2, 1];

function buildGradientVars(colors) {
  const safeColors = colors.length ? colors : ['#B5654A'];
  const vars = Object.fromEntries(GRADIENT_KEYS.map((key, index) => {
    const color = safeColors[Math.min(COLOR_MAP[index], safeColors.length - 1)];
    return [key, `radial-gradient(at ${GRADIENT_POSITIONS[index]}, ${color} 0, transparent 50%)`];
  }));
  return { ...vars, '--gradient-base': `linear-gradient(${safeColors[0]} 0 100%)` };
}

function getEdgeProximity(element, x, y) {
  const { width, height } = element.getBoundingClientRect();
  const cx = width / 2;
  const cy = height / 2;
  const dx = x - cx;
  const dy = y - cy;
  const distanceX = dx === 0 ? Infinity : cx / Math.abs(dx);
  const distanceY = dy === 0 ? Infinity : cy / Math.abs(dy);
  return Math.min(Math.max(1 / Math.min(distanceX, distanceY), 0), 1);
}

function getCursorAngle(element, x, y) {
  const { width, height } = element.getBoundingClientRect();
  const radians = Math.atan2(y - height / 2, x - width / 2);
  return (radians * (180 / Math.PI) + 90 + 360) % 360;
}

function updateGlowPosition(element, x, y, edgeSensitivity, minimumEdgeProximity = 0, getAngle = getCursorAngle) {
  const rect = element.getBoundingClientRect();
  const localX = x - rect.left;
  const localY = y - rect.top;
  const edge = getEdgeProximity(element, localX, localY);
  const edgeProximity = Math.max(edge * 100, minimumEdgeProximity);
  element.style.setProperty('--edge-proximity', `${edgeProximity.toFixed(3)}`);
  element.style.setProperty('--cursor-angle', `${getAngle(element, localX, localY).toFixed(3)}deg`);
  element.style.setProperty('--edge-sensitivity', edgeSensitivity);
}

export default function BorderGlow({
  children,
  className = '',
  edgeSensitivity = 30,
  glowColor = '40 80 80',
  backgroundColor = '#120F17',
  borderRadius = 28,
  glowRadius = 40,
  glowIntensity = 1,
  coneSpread = 25,
  animated = false,
  colors = ['#c084fc', '#f472b6', '#38bdf8'],
  fillOpacity = 0.5,
  pointerPosition,
  minimumEdgeProximity = 0,
  style,
}) {
  const cardRef = useRef(null);

  const handlePointerMove = useCallback((event) => {
    if (!cardRef.current) return;
    updateGlowPosition(cardRef.current, event.clientX, event.clientY, edgeSensitivity, minimumEdgeProximity);
  }, [edgeSensitivity, minimumEdgeProximity]);

  useEffect(() => {
    if (!pointerPosition || !cardRef.current) return;
    updateGlowPosition(cardRef.current, pointerPosition.x, pointerPosition.y, edgeSensitivity, minimumEdgeProximity);
  }, [edgeSensitivity, minimumEdgeProximity, pointerPosition]);

  useEffect(() => {
    if (!animated || !cardRef.current) return undefined;
    const card = cardRef.current;
    card.classList.add('sweep-active');
    card.style.setProperty('--edge-proximity', '100');
    card.style.setProperty('--cursor-angle', '110deg');
    const timer = window.setTimeout(() => {
      card.style.setProperty('--edge-proximity', '0');
      card.classList.remove('sweep-active');
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [animated]);

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      className={`border-glow-card is-active ${className}`}
      style={{
        '--card-bg': backgroundColor,
        '--edge-sensitivity': edgeSensitivity,
        '--border-radius': `${borderRadius}px`,
        '--glow-padding': `${glowRadius}px`,
        '--cone-spread': coneSpread,
        '--fill-opacity': fillOpacity,
        ...buildGlowVars(glowColor, glowIntensity),
        ...buildGradientVars(colors),
        ...style,
      }}
    >
      <span className="edge-light" />
      <div className="border-glow-inner">{children}</div>
    </div>
  );
}
