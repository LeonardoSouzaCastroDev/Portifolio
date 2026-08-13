import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import Balloon from '../Balloon/Balloon';
import { INTRO_COMPLETE_DURATION } from '../../config/constants';
import './Intro.css';

function Intro({ onEntered }) {
  const revealRef = useRef(null);
  const balloonLayerRef = useRef(null);
  const openedRef = useRef(false);
  const [isOpening, setIsOpening] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  const openPortfolio = useCallback(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    setIsOpening(true);

    const timeline = gsap.timeline({ onComplete: onEntered });
    timeline
      .to(balloonLayerRef.current, {
        yPercent: -100,
        scale: 0.94,
        opacity: 0,
        duration: INTRO_COMPLETE_DURATION,
        ease: 'power4.inOut',
      })
      .to(revealRef.current, {
        yPercent: -100,
        duration: INTRO_COMPLETE_DURATION,
        ease: 'power4.inOut',
      }, '<');
  }, [onEntered]);

  return (
    <section className="intro" aria-label="Entrada do portfolio">
      <div className="intro-reveal" ref={revealRef} />
      <div className="balloon-layer" ref={balloonLayerRef}>
        <div className="balloon-model-wrapper">
          <Balloon isPulling={isOpening} />
          <button
            className="balloon-trigger"
            type="button"
            aria-label="Clique no balao para entrar no portfolio"
            onClick={openPortfolio}
            disabled={isOpening}
          />
        </div>
      </div>
    </section>
  );
}

export default Intro;
