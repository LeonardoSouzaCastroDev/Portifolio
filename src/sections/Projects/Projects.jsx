import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import ProjectOverlay from '../../components/ProjectOverlay/ProjectOverlay';
import { projects } from '../../data/projects';
import './Projects.css';

const InfiniteMenu = lazy(() => import('../../components/react-bits/InfiniteMenu/InfiniteMenu'));

function Projects() {
  const [activeProject, setActiveProject] = useState(projects[0]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [hiddenProjectIndex, setHiddenProjectIndex] = useState(-1);
  const [isMoving, setIsMoving] = useState(false);
  const copyRef = useRef(null);
  const activeSlugRef = useRef(projects[0].slug);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.set(copyRef.current?.querySelectorAll('.project-copy-item'), { opacity: 0, y: 14 });
      gsap.set(copyRef.current?.querySelectorAll('.project-copy-item')[0], { opacity: 1, y: 0 });
    }, copyRef);
    return () => ctx.revert();
  }, []);

  const handleActive = useCallback((project) => {
    if (!project || activeSlugRef.current === project.slug) return;
    activeSlugRef.current = project.slug;
    setActiveProject(project);
    if (!copyRef.current) return;
    const items = copyRef.current.querySelectorAll('.project-copy-item');
    gsap.killTweensOf(items);
    gsap.fromTo(items, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .45, stagger: .035, ease: 'power3.out' });
  }, []);

  const handleSelect = useCallback((project, _index, origin) => {
    if (!project || project.slug !== activeSlugRef.current) return;
    setHiddenProjectIndex(-1);
    setSelectedProject({ project, origin });
  }, []);

  const handleClose = useCallback(() => {
    setSelectedProject(null);
    setHiddenProjectIndex(-1);
  }, []);

  const handleFullyOpen = useCallback(() => {
    if (selectedProject) setHiddenProjectIndex(projects.indexOf(selectedProject.project));
  }, [selectedProject]);

  return (
    <section className="projects" id="projects" aria-labelledby="projects-title">
      <div className="projects-header">
        <div><p className="projects-kicker">02 / TRABALHOS SELECIONADOS</p><h2 className="projects-heading" id="projects-title">ALGUMAS COISAS<br /><em>QUE EU CRIEI.</em></h2></div>
        <p className="projects-aside">Arraste a órbita.<br />Encontre seu caminho.</p>
      </div>
      <div className={`projects-stage ${isMoving ? 'projects-stage--moving' : ''}`}>
        <Suspense fallback={<div className="infinite-menu-loading">CARREGANDO ÓRBITA</div>}>
          <InfiniteMenu
            items={projects}
            scale={3}
            hiddenItemIndex={hiddenProjectIndex}
            onActiveChange={handleActive}
            onMovingChange={setIsMoving}
            onSelect={handleSelect}
          />
        </Suspense>
        <div className="project-copy project-copy--left" ref={copyRef}>
          <span className="project-copy-item project-number">PROJETO {String(projects.indexOf(activeProject) + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}</span>
          <strong className="project-copy-item project-title">{activeProject.title}</strong>
          <p className="project-copy-item project-description">{activeProject.description}</p>
        </div>
        <div className="project-copy project-copy--right">
          <span className="project-copy-item project-year">{activeProject.year}</span>
          <div className="project-techs project-copy-item">{activeProject.technologies.map((technology) => <span key={technology}>{technology}</span>)}</div>
        </div>
        <div className="projects-drag-label">ARRASTE PARA GIRAR <span>↔</span></div>
      </div>
      <ProjectOverlay
        project={selectedProject?.project}
        origin={selectedProject?.origin}
        onFullyOpen={handleFullyOpen}
        onClose={handleClose}
      />
    </section>
  );
}

export default Projects;
