import { useState, useEffect, useRef } from 'react';

const MAX_GUESSES = 6;
const ARROWS = ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'];

function haversineMi([lon1, lat1], [lon2, lat2]) {
  const R = 3958.7613;
  const lat1r = (lat1 * Math.PI) / 180;
  const lat2r = (lat2 * Math.PI) / 180;
  const dlat = ((lat2 - lat1) * Math.PI) / 180;
  const dlon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(lat1r) * Math.cos(lat2r) * Math.sin(dlon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg([lon1, lat1], [lon2, lat2]) {
  const lat1r = (lat1 * Math.PI) / 180;
  const lat2r = (lat2 * Math.PI) / 180;
  const dlon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dlon) * Math.cos(lat2r);
  const x =
    Math.cos(lat1r) * Math.sin(lat2r) -
    Math.sin(lat1r) * Math.cos(lat2r) * Math.cos(dlon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function arrowFor(deg) {
  return ARROWS[Math.floor((deg + 22.5) / 45) % 8];
}

function todayOrdinal() {
  const now = new Date();
  const utcMidnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor(utcMidnight / 86400000);
}

function todayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function storageKey(dateStr) {
  return `naturle:${dateStr}`;
}

function loadSaved(dateStr) {
  try {
    const raw = localStorage.getItem(storageKey(dateStr));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistSaved(dateStr, payload) {
  try {
    localStorage.setItem(storageKey(dateStr), JSON.stringify(payload));
  } catch {
    // ignore quota/unavailable
  }
}

function formatMinutes(mins) {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// Shared OSRM cache — concurrent callers dedupe on the same key.
const routePromises = new Map();

function routeKey(a, b) {
  return `${a.lonlat[0]},${a.lonlat[1]}|${b.lonlat[0]},${b.lonlat[1]}`;
}

async function fetchOSRM(a, b) {
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${a.lonlat[0]},${a.lonlat[1]};${b.lonlat[0]},${b.lonlat[1]}` +
      `?overview=false`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const body = await res.json();
    if (body.code !== 'Ok' || !body.routes || body.routes.length === 0) return null;
    const r = body.routes[0];
    return { duration_s: r.duration, distance_m: r.distance };
  } catch {
    return null;
  }
}

function warmRoute(a, b) {
  const key = routeKey(a, b);
  if (!routePromises.has(key)) {
    routePromises.set(key, fetchOSRM(a, b));
  }
  return routePromises.get(key);
}

function Game() {
  const [parks, setParks] = useState([]);
  const [parkByName, setParkByName] = useState({});
  const [todaysPark, setTodaysPark] = useState(null);
  const [maxDist, setMaxDist] = useState(0);
  const [dateStr, setDateStr] = useState(null);

  const [guesses, setGuesses] = useState([]);
  const [over, setOver] = useState(false);
  const [won, setWon] = useState(false);
  const [answer, setAnswer] = useState(null);

  const [inputValue, setInputValue] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [errorMsg, setErrorMsg] = useState('');

  const [journeyLegs, setJourneyLegs] = useState(null);
  const [journeyLoading, setJourneyLoading] = useState(false);
  const [journeyFailed, setJourneyFailed] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);

  const comboboxRef = useRef(null);
  const flashTimerRef = useRef(null);

  // Initial load of park data + resume saved state
  useEffect(() => {
    let cancelled = false;
    fetch('parks.json')
      .then((r) => r.json())
      .then((raw) => {
        if (cancelled) return;
        const ids = Object.keys(raw.PARKNAME);
        const pks = ids.map((id) => ({
          id,
          name: raw.PARKNAME[id],
          svg: raw.svg[id],
          lonlat: raw.latlon_centroid[id],
        }));
        const byName = Object.fromEntries(pks.map((p) => [p.name, p]));
        let maxD = 0;
        for (let i = 0; i < pks.length; i++) {
          for (let j = i + 1; j < pks.length; j++) {
            const d = haversineMi(pks[i].lonlat, pks[j].lonlat);
            if (d > maxD) maxD = d;
          }
        }
        const today = pks[todayOrdinal() % pks.length];
        const ds = todayDateStr();

        setParks(pks);
        setParkByName(byName);
        setTodaysPark(today);
        setMaxDist(maxD);
        setDateStr(ds);

        const saved = loadSaved(ds);
        if (saved) {
          setGuesses(saved.guesses || []);
          setOver(!!saved.over);
          setWon(!!saved.won);
          setAnswer(saved.answer || null);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close suggestions when clicking outside the combobox
  useEffect(() => {
    function onDocClick(e) {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target)) {
        setSuggestionsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  // Build journey when game ends
  useEffect(() => {
    if (!over || guesses.length === 0 || !todaysPark) return undefined;
    let cancelled = false;
    setJourneyLoading(true);
    setJourneyFailed(false);
    setJourneyLegs(null);

    const stops = guesses.map((g) => parkByName[g.name]).filter(Boolean);
    if (stops.length === 0 || stops[stops.length - 1].name !== todaysPark.name) {
      stops.push(todaysPark);
    }
    const pairs = [];
    for (let i = 0; i < stops.length - 1; i++) pairs.push([stops[i], stops[i + 1]]);

    Promise.all(pairs.map(([a, b]) => warmRoute(a, b)))
      .then((routes) => {
        if (cancelled) return;
        const legs = pairs.map(([a, b], i) => {
          const r = routes[i];
          if (r) {
            return {
              from: a.name,
              to: b.name,
              drive_time_min: Math.round(r.duration_s / 60),
              drive_distance_mi: +(r.distance_m / 1609.344).toFixed(1),
              estimated: false,
            };
          }
          const d = haversineMi(a.lonlat, b.lonlat);
          return {
            from: a.name,
            to: b.name,
            drive_time_min: Math.round(((d * 1.3) / 55) * 60),
            drive_distance_mi: +(d * 1.3).toFixed(1),
            estimated: true,
          };
        });
        setJourneyLegs(legs);
        setJourneyLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setJourneyLoading(false);
          setJourneyFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
    // Only rebuild when the game transitions to `over`; guesses/parkByName are
    // stable once the game ends, and we don't want intermediate rebuilds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  // Clean up flash timer on unmount
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  function flashError(msg) {
    setErrorMsg(msg);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setErrorMsg((prev) => (prev === msg ? '' : prev));
    }, 2500);
  }

  function filterOptions(query) {
    const q = query.trim().toLowerCase();
    const taken = new Set(guesses.map((g) => g.name));
    const pool = parks
      .map((p) => p.name)
      .filter((n) => !taken.has(n))
      .sort();
    if (!q) return pool;
    const starts = [];
    const contains = [];
    for (const name of pool) {
      const lower = name.toLowerCase();
      if (lower.startsWith(q)) starts.push(name);
      else if (lower.includes(q)) contains.push(name);
    }
    return [...starts, ...contains];
  }

  const currentMatches = filterOptions(inputValue);

  function evaluateGuess(name) {
    const guessed = parkByName[name];
    if (guessed.name === todaysPark.name) {
      return { correct: true, distance_mi: 0, arrow: '🎯', proximity_pct: 100 };
    }
    const d = haversineMi(guessed.lonlat, todaysPark.lonlat);
    const b = bearingDeg(guessed.lonlat, todaysPark.lonlat);
    return {
      correct: false,
      distance_mi: +d.toFixed(1),
      arrow: arrowFor(b),
      proximity_pct: +(Math.max(0, 1 - d / maxDist) * 100).toFixed(1),
    };
  }

  function submitGuess() {
    if (over || !todaysPark) return;
    const name = inputValue.trim();
    const optionsSet = new Set(parks.map((p) => p.name));
    if (!optionsSet.has(name)) {
      flashError('Pick a park from the list.');
      return;
    }
    if (guesses.some((g) => g.name === name)) {
      flashError('Already guessed.');
      return;
    }

    const prev = guesses.length > 0 ? parkByName[guesses[guesses.length - 1].name] : null;
    const data = evaluateGuess(name);
    const guessedPark = parkByName[name];

    if (prev && prev.name !== name) warmRoute(prev, guessedPark);
    if (!data.correct) warmRoute(guessedPark, todaysPark);

    const entry = {
      name,
      distance: data.distance_mi,
      arrow: data.arrow,
      proximity: data.proximity_pct,
      correct: data.correct,
    };
    const next = [...guesses, entry];
    setGuesses(next);
    setInputValue('');
    setSuggestionsOpen(false);
    setActiveIndex(-1);
    setErrorMsg('');

    if (data.correct) {
      setOver(true);
      setWon(true);
      setAnswer(name);
      persistSaved(dateStr, { guesses: next, over: true, won: true, answer: name });
    } else if (next.length >= MAX_GUESSES) {
      setOver(true);
      setWon(false);
      setAnswer(todaysPark.name);
      persistSaved(dateStr, {
        guesses: next,
        over: true,
        won: false,
        answer: todaysPark.name,
      });
    } else {
      persistSaved(dateStr, { guesses: next, over: false, won: false, answer: null });
    }
  }

  function replay() {
    if (!dateStr) return;
    try {
      localStorage.removeItem(storageKey(dateStr));
    } catch {
      // ignore
    }
    setGuesses([]);
    setOver(false);
    setWon(false);
    setAnswer(null);
    setInputValue('');
    setErrorMsg('');
    setJourneyLegs(null);
    setJourneyLoading(false);
    setJourneyFailed(false);
    setSuggestionsOpen(false);
    setActiveIndex(-1);
  }

  function giveUp() {
    if (over || !todaysPark) return;
    if (!window.confirm("Give up and reveal today's park?")) return;
    setOver(true);
    setWon(false);
    setAnswer(todaysPark.name);
    persistSaved(dateStr, {
      guesses,
      over: true,
      won: false,
      answer: todaysPark.name,
    });
  }

  function pickSuggestion(i) {
    if (i < 0 || i >= currentMatches.length) return;
    setInputValue(currentMatches[i]);
    setSuggestionsOpen(false);
    setActiveIndex(-1);
  }

  function onInputKeydown(e) {
    const visible = suggestionsOpen && currentMatches.length > 0;
    if (e.key === 'ArrowDown') {
      if (!visible) setSuggestionsOpen(true);
      setActiveIndex((i) => Math.min(currentMatches.length - 1, i + 1));
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      if (!visible) return;
      setActiveIndex((i) => Math.max(0, i - 1));
      e.preventDefault();
    } else if (e.key === 'Enter') {
      if (visible && activeIndex >= 0) {
        pickSuggestion(activeIndex);
        e.preventDefault();
      } else {
        submitGuess();
      }
    } else if (e.key === 'Escape') {
      setSuggestionsOpen(false);
      setActiveIndex(-1);
    }
  }

  if (loadFailed) {
    return <div className="Game">Failed to load park data.</div>;
  }
  if (!todaysPark) {
    return <div className="Game">Loading…</div>;
  }

  const left = MAX_GUESSES - guesses.length;
  const totalMin = journeyLegs
    ? journeyLegs.reduce((s, l) => s + l.drive_time_min, 0)
    : 0;
  const totalMi = journeyLegs
    ? journeyLegs.reduce((s, l) => s + l.drive_distance_mi, 0)
    : 0;
  const anyEstimated = journeyLegs ? journeyLegs.some((l) => l.estimated) : false;

  return (
    <div className="Game">
      <div className="shape-wrap">
        <div
          className="shape"
          dangerouslySetInnerHTML={{ __html: todaysPark.svg }}
        />
      </div>

      <div className="input-row">
        <div className="combobox" ref={comboboxRef}>
          <input
            className="guess-input"
            type="text"
            placeholder="Type a national park..."
            autoComplete="off"
            spellCheck="false"
            value={inputValue}
            disabled={over}
            onChange={(e) => {
              setInputValue(e.target.value);
              setSuggestionsOpen(true);
              setActiveIndex(-1);
            }}
            onFocus={() => {
              if (!over) setSuggestionsOpen(true);
            }}
            onKeyDown={onInputKeydown}
          />
          {suggestionsOpen && !over && (
            <ul className="suggestions">
              {currentMatches.length === 0 ? (
                <li className="empty">No matches</li>
              ) : (
                currentMatches.map((name, i) => (
                  <li
                    key={name}
                    className={i === activeIndex ? 'active' : ''}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickSuggestion(i);
                    }}
                  >
                    {name}
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        <button className="guess-btn" onClick={submitGuess} disabled={over}>
          Guess
        </button>
      </div>

      {!over && (
        <div className="counter">
          {left} guess{left === 1 ? '' : 'es'} left
        </div>
      )}

      <ul className="guesses">
        {guesses.map((g, i) => (
          <li key={i} className={'guess-row' + (g.correct ? ' correct' : '')}>
            <span className="name">{g.name}</span>
            <span className="distance">{g.correct ? '—' : `${g.distance} mi`}</span>
            <span className="arrow">{g.arrow}</span>
            <span className="proximity" title={`${g.proximity}% proximity`}>
              <span style={{ width: `${g.proximity}%` }} />
            </span>
          </li>
        ))}
      </ul>

      <div className="status">
        {errorMsg && <span className="error">{errorMsg}</span>}
        {over && won && (
          <span className="win">Solved in {guesses.length}! 🌲</span>
        )}
        {over && !won && (
          <span className="lose">
            {guesses.length < MAX_GUESSES ? 'Gave up' : 'Out of guesses'}
            {' — it was '}
            <strong>{answer}</strong>.
          </span>
        )}
      </div>

      {!over && (
        <button className="give-up-btn" onClick={giveUp}>
          Give up
        </button>
      )}
      {over && (
        <button className="replay-btn" onClick={replay}>
          Play again
        </button>
      )}

      {over && guesses.length > 0 && (
        <section className="journey">
          <h2>Your road trip to the answer</h2>
          {journeyLoading && (
            <div className="journey-loading">Plotting route…</div>
          )}
          {journeyFailed && (
            <div className="journey-loading">Could not plot route.</div>
          )}
          {journeyLegs && (
            <>
              <ol className="journey-legs">
                {journeyLegs.map((leg, i) => (
                  <li key={i}>
                    {leg.from} → {leg.to}: {formatMinutes(leg.drive_time_min)} (
                    {leg.drive_distance_mi.toLocaleString()} mi)
                    {leg.estimated && (
                      <span className="est">(estimated — no road route)</span>
                    )}
                  </li>
                ))}
              </ol>
              <div className="journey-total">
                {`Total: ${formatMinutes(totalMin)} · ${totalMi.toLocaleString(
                  undefined,
                  { maximumFractionDigits: 1 }
                )} mi${anyEstimated ? ' (includes estimates)' : ''}`}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default Game;
