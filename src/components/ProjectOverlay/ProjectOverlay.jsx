import { useCallback, useEffect, useMemo, useState } from 'react';
import ScrollExpand from '../react-bits/ScrollExpand/ScrollExpand';
import './ProjectOverlay.css';

function ProjectOverlay({ project, origin, onClose }) {
  const [isClosing, setIsClosing] = useState(false);
  const normalizedOrigin = useMemo(() => {
    if (!origin || typeof window === 'undefined') return null;
    const size = origin.size || Math.min(window.innerWidth, window.innerHeight) * 0.48;
    return {
      x: (origin.x / window.innerWidth) * 100,
      y: (origin.y / window.innerHeight) * 100,
      width: (size / window.innerWidth) * 100,
      height: (size / window.innerHeight) * 100,
    };
  }, [origin]);

  const startFrame = normalizedOrigin || { width: 22, height: 42 };

  useEffect(() => {
    if (!project) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setIsClosing(false);
    return () => { document.body.style.overflow = previousOverflow; };
  }, [project]);

  const handleComplete = useCallback((progress) => {
    if (isClosing && progress === 0) onClose();
  }, [isClosing, onClose]);

  if (!project) return null;

  return (
    <div className="project-overlay" role="dialog" aria-modal="true" aria-label={`Detalhes do projeto ${project.title}`}>
      <button className="project-overlay__back" type="button" onClick={() => setIsClosing(true)} disabled={isClosing}>
        <span>←</span> VOLTAR
      </button>
      <ScrollExpand
        src={project.image}
        alt={`Imagem do projeto ${project.title}`}
        controlled
        expanded={!isClosing}
        origin={normalizedOrigin}
        startWidth={startFrame.width}
        startHeight={startFrame.height}
        startRadius={999}
        endRadius={0}
        mediaZoom={1.22}
        overlayScrim={0.72}
        className="project-expand"
        onAnimationComplete={handleComplete}
      >
        <div className="project-overlay__content">
          <span className="project-overlay__eyebrow">PROJETO / {project.year}</span>
          <h2>{project.title}</h2>
          <p>{project.longDescription || project.description}</p>
          <div className="project-overlay__details">
            <span><small>CLIENTE</small>{project.client}</span>
            <span><small>PAPEL</small>{project.role}</span>
            <span><small>DURAÇÃO</small>{project.duration}</span>
          </div>
          <div className="project-overlay__footer">
            <span>{project.services?.join(' · ') || project.technologies.join(' · ')}</span>
            <a href={project.link}>ABRIR CASE ↗</a>
          </div>
        </div>
      </ScrollExpand>
    </div>
  );
}

export default ProjectOverlay;
