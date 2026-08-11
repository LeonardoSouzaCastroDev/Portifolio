import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import Lanyard from '../react-bits/Lanyard/Lanyard';
import { INTRO_COMPLETE_DURATION, INTRO_PULL_THRESHOLD } from '../../config/constants';
import './Intro.css';

function Intro({ onEntered }) {
  const introRef = useRef(null);
  const lanyardLayerRef = useRef(null);
  const revealRef = useRef(null);
  const timelineRef = useRef(null);
  const openedRef = useRef(false);
  const progressLabelRef = useRef('01 / 03');
  const [progressLabel, setProgressLabel] = useState('01 / 03');
  const [isHolding, setIsHolding] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      timelineRef.current = gsap.timeline({ paused: true })
        .to(revealRef.current, {
          clipPath: 'inset(0% 0% 0% 0% round 0px)',
          filter: 'blur(0px)',
          scale: 1,
          ease: 'none',
          duration: 1,
        }, 0)
        .to(introRef.current?.querySelector('.intro-grid'), {
          opacity: 0.2,
          ease: 'none',
          duration: 0.6,
        }, 0)
        .to(introRef.current?.querySelector('.intro-copy'), {
          yPercent: -18,
          opacity: 0,
          ease: 'power2.in',
          duration: 0.32,
        }, 0.55)
        .to(lanyardLayerRef.current, {
          yPercent: -120,
          scale: 0.9,
          opacity: 0,
          ease: 'power4.inOut',
          duration: 0.42,
        }, 0.58);
    }, introRef);
    return () => { ctx.revert(); };
  }, []);

  const updateProgress = useCallback((value) => {
    const progress = Math.max(0, Math.min(1, value));
    timelineRef.current?.progress(progress);
    const nextLabel = progress > 0.66 ? '03 / 03' : progress > 0.32 ? '02 / 03' : '01 / 03';
    if (progressLabelRef.current !== nextLabel) {
      progressLabelRef.current = nextLabel;
      setProgressLabel(nextLabel);
    }
    if (progress >= INTRO_PULL_THRESHOLD && !openedRef.current) openPortfolio();
  }, []);

  const openPortfolio = useCallback(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    setIsLocked(true);
    setIsHolding(false);
    const tween = gsap.to(timelineRef.current, {
      progress: 1,
      duration: INTRO_COMPLETE_DURATION,
      ease: 'power3.out',
      onComplete: () => onEntered(),
    });
    return () => tween.kill();
  }, [onEntered]);

  const handleDragEnd = useCallback((value) => {
    if (value >= INTRO_PULL_THRESHOLD) openPortfolio();
  }, [openPortfolio]);

  const handleReducedMotion = () => {
    timelineRef.current?.progress(1);
    onEntered();
  };

  return (
    <section className="intro" ref={introRef} aria-label="Entrada do portfólio">
      <div className="intro-reveal" ref={revealRef}>
        <div className="intro-grid" aria-hidden="true" />
      </div>
      <div className="intro-meta intro-meta--top">
        <span>AM / 2026</span>
        <span>TECNOLOGIA CRIATIVA</span>
      </div>
      <div className="intro-copy">
        <p className="eyebrow">UM PORTFÓLIO EM MOVIMENTO</p>
        <p className="intro-instruction" data-holding={isHolding}>{isHolding ? 'CONTINUE PUXANDO' : 'PUXE PARA ENTRAR'}</p>
        <span className="intro-progress">{progressLabel}</span>
      </div>
      <div className="lanyard-layer" ref={lanyardLayerRef}>
        <Lanyard
          position={[0, 0, 20]}
          gravity={[0, -40, 0]}
          frontImage="/lanyard/card-front.svg"
          backImage="/lanyard/card-back.svg"
          imageFit="cover"
          disabled={isLocked}
          onDragStart={() => setIsHolding(true)}
          onDragEnd={handleDragEnd}
          onPullProgress={updateProgress}
        />
      </div>
      <p className="intro-hint">SEGURE O CRACHÁ · PUXE PARA BAIXO OU PARA FORA</p>
      <button className="reduced-motion-entry" type="button" onClick={handleReducedMotion}>
        ENTRAR SEM MOVIMENTO
      </button>
    </section>
  );
}

export default Intro;
