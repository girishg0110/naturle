import './App.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import icon from "./logo.svg";
import Game from './components/Game.js';
import { useState, useEffect } from "react";

function App() {
  let [dailyProblem, setDailyProblem] = useState(false);
  
  useEffect(() => {
      fetch(`/dailyproblem`)
        .then((res) => res.json())
        .then((json) => setDailyProblem(json));
    },
    []
  )

  return (
    <div className="App">
      {dailyProblem && <Game problem={dailyProblem}/>}
    </div>
  );
}

export default App;
