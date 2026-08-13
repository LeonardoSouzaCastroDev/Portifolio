import { useEffect, useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import DotField from '../react-bits/DotField/DotField';
import Navbar from '../Navbar/Navbar';
import Hero from '../../sections/Hero/Hero';
import Projects from '../../sections/Projects/Projects';
import './PortfolioShell.css';

gsap.registerPlugin(ScrollTrigger);

function PortfolioShell({ isEntered }) {
  const shellRef = useRef(null);

  useEffect(() => {
    if (!isEntered || window.location.hash !== '#projects') return undefined;
    const frame = requestAnimationFrame(() => {
      document.getElementById('projects')?.scrollIntoView({ block: 'start' });
      requestAnimationFrame(() => {
        ScrollTrigger.refresh();
        ScrollTrigger.update();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isEntered]);

  useLayoutEffect(() => {
    if (!isEntered) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo('.navbar', { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: .8, ease: 'power3.out', delay: .08 });
      gsap.from('.hero .hero-line__inner', { yPercent: 108, duration: 1.15, stagger: .08, ease: 'power4.out', delay: .12 });
      gsap.from('.hero .hero-fade', { y: 20, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', delay: .42 });
      gsap.from('.projects-kicker', { immediateRender: false, scrollTrigger: { trigger: '.projects', start: 'top 72%' }, y: 18, opacity: 0, duration: .8, ease: 'power3.out' });
      gsap.from('.projects-heading', { immediateRender: false, scrollTrigger: { trigger: '.projects', start: 'top 68%' }, yPercent: 70, opacity: 0, duration: 1, ease: 'power4.out' });
      gsap.from('.projects-stage', { immediateRender: false, scrollTrigger: { trigger: '.projects-stage', start: 'top 80%' }, y: 70, scale: .96, opacity: 0, duration: 1.1, ease: 'power3.out' });
    }, shellRef);
    return () => ctx.revert();
  }, [isEntered]);

  return (
    <div className={`portfolio-shell ${isEntered ? 'portfolio-shell--entered' : ''}`} ref={shellRef}>
      <div className="portfolio-background">{isEntered && <DotField dotRadius={1.5} dotSpacing={14} bulgeStrength={67} glowRadius={160} sparkle={false} waveAmplitude={0} />}</div>
      <Navbar visible={isEntered} />
      <Hero />
      {isEntered && <Projects />}
      <footer className="site-footer">
        <span>© 2026 ALEX MORGAN</span>
        <span>FEITO COM CURIOSIDADE</span>
        <a href="mailto:hello@alexmorgan.dev">VAMOS CONVERSAR ↗</a>
      </footer>
    </div>
  );
}

export default PortfolioShell;
