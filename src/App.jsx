import { useState } from 'react';
import Intro from './components/Intro/Intro';
import PortfolioShell from './components/PortfolioShell/PortfolioShell';
import ViewportScrollbar from './components/ViewportScrollbar/ViewportScrollbar';
import ClickSpark from './components/react-bits/ClickSpark/ClickSpark';
import { SKIP_INTRO } from './config/constants';

function App() {
  const [isEntered, setIsEntered] = useState(SKIP_INTRO);

  return (
    <ClickSpark
      sparkColor="#F0EAE0"
      sparkSize={10}
      sparkRadius={15}
      sparkCount={8}
      duration={400}
    >
      <main className={isEntered ? 'app app--entered' : 'app'}>
        <PortfolioShell isEntered={isEntered} />
        <ViewportScrollbar visible={isEntered} />
        {!isEntered && <Intro onEntered={() => setIsEntered(true)} />}
      </main>
    </ClickSpark>
  );
}

export default App;
