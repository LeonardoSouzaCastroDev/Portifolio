import { useCallback, useLayoutEffect, useMemo } from 'react';
import ScrollExpand from '../react-bits/ScrollExpand/ScrollExpand';
import AccordionGallery from '../react-bits/AccordionGallery/AccordionGallery';
import './ProjectOverlay.css';

function ProjectOverlay({ project, origin, onClose, onFullyOpen }) {
  const normalizedOrigin = useMemo(() => {
    if (!origin || typeof window === 'undefined') return null;
    const size = origin.size || Math.min(window.innerWidth, window.innerHeight) * 0.48;
    const centerX = origin.centerX ?? origin.x;
    const centerY = origin.centerY ?? origin.y;
    return {
      x: (centerX / window.innerWidth) * 100,
      y: (centerY / window.innerHeight) * 100,
      width: ((origin.width || size) / window.innerWidth) * 100,
      height: ((origin.height || size) / window.innerHeight) * 100,
    };
  }, [origin]);

  const startFrame = normalizedOrigin || { width: 22, height: 42 };
  useLayoutEffect(() => {
    if (!project) return undefined;
    const previousOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.classList.add('project-overlay-open');
    return () => {
      document.body.style.overflow = previousOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
      document.body.classList.remove('project-overlay-open');
    };
  }, [project]);

  const beginClose = useCallback(() => onClose(), [onClose]);

  const handleComplete = useCallback((progress) => {
    if (progress === 1) onFullyOpen?.();
  }, [onFullyOpen]);

  if (!project) return null;

  const galleryItems = [
    { image: project.image, label: project.title },
    ...(project.gallery || []),
  ];

  return (
    <div className="project-overlay" role="dialog" aria-modal="true" aria-label={`Detalhes do projeto ${project.title}`}>
      <button className="project-overlay__back" type="button" onClick={beginClose}>
        <span>←</span> VOLTAR
      </button>
      <ScrollExpand
        src={project.image}
        alt={`Imagem do projeto ${project.title}`}
        controlled
        expanded
        origin={normalizedOrigin}
        startWidth={startFrame.width}
        startHeight={startFrame.height}
        startRadius={999}
        endRadius={0}
        mediaZoom={1.22}
        overlayScrim={0}
        mediaContent={(
          <div className="project-overlay__gallery-wrap">
            <AccordionGallery
              items={galleryItems}
              defaultIndex={0}
              expandRatio={0.52}
              trigger="hover"
              accentColor="var(--accent)"
              overlayColor="#060010"
              textColor="#ffffff"
              grayscale={false}
              showLabels
              duration={0.6}
              ease="power3.out"
              parallax={0.5}
              tilt={8}
              stagger={0.06}
              height="100%"
              gap={14}
              radius={16}
              orientation="horizontal"
              className="project-overlay__gallery"
            />
          </div>
        )}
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
