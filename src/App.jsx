import { useState } from 'react';
import Intro from './components/Intro/Intro';
import PortfolioShell from './components/PortfolioShell/PortfolioShell';
import { SKIP_INTRO } from './config/constants';

function App() {
  const [isEntered, setIsEntered] = useState(SKIP_INTRO);

  return (
    <main className={isEntered ? 'app app--entered' : 'app'}>
      <PortfolioShell isEntered={isEntered} />
      {!isEntered && <Intro onEntered={() => setIsEntered(true)} />}
    </main>
  );
}

export default App;
