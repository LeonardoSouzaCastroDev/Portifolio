import './Hero.css';

function Hero() {
  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="hero-top hero-fade"><span>PORTFÓLIO / 2026</span><span>BASEADO EM SÃO PAULO · TRABALHO GLOBAL</span></div>
      <div className="hero-title" id="hero-title">
        <div className="hero-line"><span className="hero-line__inner">DESENVOLVEDOR</span></div>
        <div className="hero-line hero-line--offset"><span className="hero-line__inner">DE SOFTWARE<span className="hero-dot">.</span></span></div>
      </div>
      <div className="hero-bottom">
        <p className="hero-description hero-fade" id="about">Construindo experiências digitais<br />entre código, movimento e produto.</p>
        <div className="hero-scroll hero-fade"><span>ROLE PARA EXPLORAR</span><span className="hero-arrow">↓</span></div>
        <span className="hero-index hero-fade">01 — 04</span>
      </div>
    </section>
  );
}

export default Hero;
