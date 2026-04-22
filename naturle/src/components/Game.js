import { useState } from "react";
import Button from "react-bootstrap/Button";
import Table from "react-bootstrap/Table";
import Image from "react-bootstrap/Image";
import Form from "react-bootstrap/Form";

function Game({ problem }) {
    let [guessHistory, setGuessHistory] = useState([]);
    let [selectedGuess, setSelectedGuess] = useState("");

    function guessChanged(event) {
        setSelectedGuess(event.target.value);
    }

    function makeGuess(event) {
        event.preventDefault();
        if (selectedGuess !== "") {
            fetch("/guess", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ guess_name: selectedGuess }),
            })
              .then((res) => res.json())
              .then((json) => {
                let newGuessHistory = guessHistory.slice();
                newGuessHistory.push({
                  guess: selectedGuess,
                  hint:
                    ((json.solution == "")
                      ? json.distance + " " + json.direction
                      : "✅"),
                });
                setGuessHistory(newGuessHistory);
              });
        }
    }

    return (
      <div className="Game">
        <div
          className="problem-img"
          dangerouslySetInnerHTML={{ __html: problem.svg }}
        />
        <Table>
          <tbody>
            {guessHistory.map((item, index) => (
              <tr key={index}>
                <td key="guess">{item.guess}</td>
                <td key="hint">{item.hint}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <div style={{ display: "flex", alignItems: "center" }}>
          <Form>
            <Form.Select
              aria-label="Default select example"
              onChange={guessChanged}
            >
              <option key="">Select a national park...</option>
              {problem.options.map((item, index) => (
                <option value={item} key={index}>
                  {item}
                </option>
              ))}
            </Form.Select>
          </Form>
          <Button type="submit" onClick={makeGuess}>
            Guess!
          </Button>
        </div>
      </div>
    );
}

export default Game;
