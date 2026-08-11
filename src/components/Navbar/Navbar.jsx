import './Navbar.css';

function Navbar({ visible }) {
  return (
    <header className={`navbar ${visible ? 'navbar--visible' : ''}`}>
      <a href="#top" className="navbar-brand" aria-label="Voltar ao topo">AM<span>.</span></a>
      <nav aria-label="Navegação principal">
        <a href="#about">SOBRE</a>
        <a href="#projects" className="navbar-projects">PROJETOS</a>
        <a href="mailto:hello@alexmorgan.dev">CONTATO</a>
      </nav>
      <span className="navbar-status"><i /> DISPONÍVEL PARA TRABALHOS</span>
    </header>
  );
}

export default Navbar;
