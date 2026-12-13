/* Voice Bot Tester dashboard. React 18 + htm (no build step). Talks to the JSON API in app.py. */
const { useState, useEffect, useRef, useMemo, useCallback, createContext, useContext } = React;
const html = htm.bind(React.createElement);

// ---------------------------------------------------------------- api
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
const LIVE = ['queued', 'running', 'judging'];
const fmtTime = (s) => (s || '').replace('T', ' ').slice(0, 16);
const ago = (s) => {
  if (!s) return '';
  const d = (Date.now() - new Date(s).getTime()) / 1000;
  if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago';
  if (d < 86400) return Math.floor(d / 3600) + ' h ago'; return Math.floor(d / 86400) + ' d ago';
};

// ---------------------------------------------------------------- icons (line, 2px stroke)
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  play: 'M7 4.5v15l12-7.5z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  check: 'M20 6 9 17l-5-5',
  x: 'M18 6 6 18M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  up: 'm18 15-6-6-6 6', down: 'm6 9 6 6 6-6',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  bars: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16v-4M12 8h.01',
  stop: 'M6 6h12v12H6z',
  refresh: 'M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  ext: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  flask: 'M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3',
  layers: 'M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  key: 'M15.5 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM14.2 10.7 21 17.5V21h-3.5v-2h-2v-2h-2l-1.6-1.6',
};
const I = ({ n, s }) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${s || 2} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${P[n]} /></svg>`;

// ---------------------------------------------------------------- toasts
const ToastCtx = createContext(() => {});
function Toasts({ items }) {
  return html`<div className="toasts">${items.map(t => html`<div key=${t.id} className=${'toast' + (t.out ? ' out' : '')}><${I} n=${t.icon || 'info'} />${t.msg}</div>`)}</div>`;
}

// ---------------------------------------------------------------- hooks
function useCountUp(target, ms = 900) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (target == null || isNaN(target)) { setV(target); return; }
    const start = performance.now(), a = from.current || 0;
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 3);
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
function useMounted(delay = 30) { const [m, set] = useState(false); useEffect(() => { const h = setTimeout(() => set(true), delay); return () => clearTimeout(h); }, []); return m; }
function rippleClick(e) {
  const b = e.currentTarget, r = b.getBoundingClientRect(), s = document.createElement('span');
  const d = Math.max(r.width, r.height);
  s.className = 'ripple'; s.style.width = s.style.height = d + 'px';
  s.style.left = (e.clientX - r.left - d / 2) + 'px'; s.style.top = (e.clientY - r.top - d / 2) + 'px';
  b.appendChild(s); setTimeout(() => s.remove(), 650);
}

// ---------------------------------------------------------------- small components
function Pill({ run, step }) {
  if (step) {
    if (step.passed === true) return html`<span className="pill pass"><${I} n="check" />Pass</span>`;
    if (step.passed === false) return html`<span className="pill fail"><${I} n="x" />Fail</span>`;
    if (step.skipped) return html`<span className="pill na">Skipped</span>`;
    if (step.passed === null) return html`<span className="pill na">Not judged</span>`;
    return html`<span className="pill run">Checking</span>`;
  }
  const st = run.status;
  if (st === 'done') {
    if (run.verdict === 'pass') return html`<span className="pill pass"><${I} n="check" />Pass</span>`;
    if (run.verdict === 'fail') return html`<span className="pill fail"><${I} n="x" />Fail</span>`;
    return html`<span className="pill na">Done</span>`;
  }
  if (st === 'error') return html`<span className="pill err">Error</span>`;
  if (st === 'cancelled') return html`<span className="pill na">Cancelled</span>`;
  return html`<span className="pill run">${st[0].toUpperCase() + st.slice(1)}</span>`;
}
const Mode = ({ m }) => html`<span className="mode"><${I} n=${m === 'voice' ? 'mic' : 'chat'} />${m === 'voice' ? 'Voice' : 'Chat'}</span>`;
function Empty({ icon, title, children }) {
  return html`<div className="empty"><${I} n=${icon} s="1.5" /><b>${title}</b>${children}</div>`;
}
function Btn({ kind, icon, children, onClick, ...rest }) {
  return html`<button className=${'btn ' + (kind || '')} onClick=${(e) => { rippleClick(e); onClick && onClick(e); }} ...${rest}>${icon && html`<${I} n=${icon} />`}${children}</button>`;
}
function Seg({ value, options, onChange }) {
  const ref = useRef(null);
  const [thumb, setThumb] = useState({});
  useEffect(() => {
    const el = ref.current && ref.current.querySelector('button.on');
    if (el) setThumb({ left: el.offsetLeft + 'px', width: el.offsetWidth + 'px' });
  }, [value]);
  return html`<div className="seg" ref=${ref}><span className="thumb" style=${thumb}></span>
    ${options.map(o => html`<button key=${o.value} type="button" className=${value === o.value ? 'on' : ''} onClick=${() => onChange(o.value)}>${o.icon && html`<${I} n=${o.icon} />`}${o.label}</button>`)}</div>`;
}
const Switch = ({ on, onChange, children }) => html`<span className=${'switch' + (on ? ' on' : '')} onClick=${() => onChange(!on)} role="switch" aria-checked=${on}><span className="tr"></span>${children}</span>`;

// ---------------------------------------------------------------- charts
function Ring({ value, size = 120, stroke = 10, label }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const mounted = useMounted(60);
  const v = useCountUp(value == null ? 0 : value);
  const off = c * (1 - (mounted && value != null ? value / 100 : 0));
  return html`<svg className="ring" width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`} role="img" aria-label=${`Accuracy ${value ?? 'n/a'}%`}>
    <circle cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke="#EFE9FF" stroke-width=${stroke} />
    <circle className="arc" cx=${size / 2} cy=${size / 2} r=${r} fill="none" stroke="#6F39F5" stroke-width=${stroke} stroke-linecap="round"
      stroke-dasharray=${c} stroke-dashoffset=${off} transform=${`rotate(-90 ${size / 2} ${size / 2})`} />
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-size=${size / 4.4}>${value == null ? '–' : Math.round(v) + '%'}</text>
    ${label && html`<text x="50%" y=${size / 2 + size / 5.2} text-anchor="middle" font-size="11" fill="#6e6888" font-weight="500">${label}</text>`}
  </svg>`;
}
function Spark({ data, w = 90, h = 30 }) {
  if (!data || data.length < 2) return null;
  const xs = (i) => (i / (data.length - 1)) * w, ys = (v) => h - (v / 100) * h;
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join('');
  return html`<svg className="spark" width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} aria-hidden="true"><path d=${d} fill="none" stroke="#6F39F5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}
// Accuracy per finished run, oldest to newest. One series: Lucid line, axis 0-100%, hover crosshair + tooltip.
function TrendChart({ runs }) {
  const pts = runs.filter(r => r.accuracy != null).slice(0, 24).reverse();
  const box = useRef(null);
  const [hov, setHov] = useState(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (pts.length < 2) return html`<${Empty} icon="bars" title="Not enough runs yet">The trend appears after two judged runs.</${Empty}>`;
  const H = 220, L = 36, R = 12, T = 12, B = 26;
  const x = (i) => L + (i / (pts.length - 1)) * (W - L - R), y = (v) => T + (1 - v / 100) * (H - T - B);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.accuracy).toFixed(1)}`).join('');
  const area = line + `L${x(pts.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(x(i) - x(i - 1), y(pts[i].accuracy) - y(pts[i - 1].accuracy));
  const step = (W - L - R) / (pts.length - 1);
  const p = hov != null ? pts[hov] : null;
  return html`<div className="chart" ref=${box}>
    <svg height=${H} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Accuracy per run">
      <defs><linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6F39F5" stop-opacity=".18" /><stop offset="1" stop-color="#6F39F5" stop-opacity="0" /></linearGradient></defs>
      <g className="grid">${[0, 25, 50, 75, 100].map(v => html`<line key=${v} x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} />`)}</g>
      <g className="axis">${[0, 50, 100].map(v => html`<text key=${v} x=${L - 8} y=${y(v) + 4} text-anchor="end">${v}%</text>`)}
        <text x=${L} y=${H - 6}>${fmtTime(pts[0].created_at).slice(5)}</text>
        <text x=${W - R} y=${H - 6} text-anchor="end">${fmtTime(pts[pts.length - 1].created_at).slice(5)}</text></g>
      <path className="area" d=${area} />
      <path key=${pts.length + '-' + W} className="line" d=${line} style=${{ '--len': len }} />
      ${p && html`<line className="cross" x1=${x(hov)} x2=${x(hov)} y1=${T} y2=${y(0)} />`}
      ${pts.map((q, i) => html`<circle key=${q.id} className="pt" cx=${x(i)} cy=${y(q.accuracy)} r=${hov === i ? 6 : 4} style=${{ animationDelay: (0.4 + i * 0.04) + 's' }} />`)}
      ${pts.map((q, i) => html`<rect key=${'h' + q.id} className="hit" x=${x(i) - step / 2} y=${T} width=${step} height=${H - T - B} onMouseEnter=${() => setHov(i)} onMouseLeave=${() => setHov(null)} onClick=${() => location.hash = 'run/' + q.id} />`)}
    </svg>
    ${p && html`<div className="tip" style=${{ left: x(hov) + 'px', top: y(p.accuracy) + 'px' }}><b>${p.accuracy}%</b> · ${p.passed}/${p.judged} steps<br />${p.scenario} · ${p.mode}<br /><span style=${{ opacity: .7 }}>${fmtTime(p.created_at)}</span></div>`}
  </div>`;
}
// Pass rate per scenario: horizontal bars sorted by value, axis from 0, value labelled at the end.
function ScenarioBars({ runs }) {
  const mounted = useMounted(80);
  const rows = useMemo(() => {
    const m = {};
    runs.filter(r => r.status === 'done' && r.verdict !== 'n/a').forEach(r => {
      const k = r.scenario || '?'; m[k] = m[k] || { name: k, pass: 0, n: 0 }; m[k].n++; if (r.verdict === 'pass') m[k].pass++;
    });
    return Object.values(m).map(o => ({ ...o, rate: Math.round(100 * o.pass / o.n) })).sort((a, b) => b.rate - a.rate).slice(0, 7);
  }, [runs]);
  if (!rows.length) return html`<${Empty} icon="target" title="No judged runs yet">Pass rates per scenario show up here.</${Empty}>`;
  return html`<div className="bars">${rows.map((r, i) => html`<div className="bar" key=${r.name} title=${`${r.name}: ${r.pass} of ${r.n} runs passed`}>
    <div className="lbl"><span>${r.name}</span><b>${r.rate}% <span className="muted small">(${r.pass}/${r.n})</span></b></div>
    <div className="track"><div className="fill" style=${{ width: mounted ? r.rate + '%' : 0, transitionDelay: i * 80 + 'ms' }}></div></div></div>`)}</div>`;
}

// ---------------------------------------------------------------- live run card
function Equalizer({ phase, level }) {
  const amp = Math.max(25, Math.min(100, Math.round((level || 0) * 1400)));
  return html`<div className=${'eq ' + (phase || 'waiting')} style=${{ '--amp': phase === 'caller' ? 75 : amp }}>
    ${Array.from({ length: 48 }, (_, i) => html`<i key=${i} style=${{ '--i': (i * 7) % 13 }}></i>`)}</div>`;
}
function LiveCard({ S, onOpen }) {
  const id = S.worker.current_run;
  const [run, setRun] = useState(null);
  useEffect(() => { if (!id) return setRun(null); let on = true; api('GET', '/api/runs/' + id).then(r => on && setRun(r)).catch(() => {}); return () => { on = false; }; }, [id, S.tick]);
  if (!id || !run) return null;
  const live = S.worker.live || {};
  const total = run.scenario.steps.length, done = (run.steps || []).length;
  const phase = run.mode === 'chat' ? 'chat' : live.phase || 'waiting';
  const label = run.mode === 'chat' ? (run.status === 'judging' ? 'Judging the replies' : 'Chatting with the agent') : phase === 'bot' ? 'Agent is speaking' : phase === 'caller' ? 'Test caller is speaking' : run.status === 'judging' ? 'Transcribing and judging' : 'Listening for the agent';
  const last = (run.log || []).slice(-1)[0] || 'Starting…';
  return html`<div className="live" style=${{ cursor: 'pointer' }} onClick=${() => onOpen(id)}>
    <div className="orb"></div>
    <div className="row"><span className="dot on light"></span><span className="ph2">Live now · ${label}</span><span className="grow"></span><${Mode} m=${run.mode} /></div>
    <h3 className="mt">${run.scenario.name}</h3>
    <div className="small" style=${{ color: 'rgba(255,255,255,.75)' }}>${run.agent.name}</div>
    <${Equalizer} phase=${phase} level=${live.level} />
    <div className="dots">${run.scenario.steps.map((_, i) => html`<span key=${i} className=${i < done ? 'done' : i === done ? 'cur' : ''}></span>`)}</div>
    <div className="small mt" style=${{ color: 'rgba(255,255,255,.8)', fontFamily: 'ui-monospace, Menlo, monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>${last}</div>
    <div className="small" style=${{ color: 'var(--pale-lucid)', marginTop: 4 }}>Step ${Math.min(done + 1, total)} of ${total}</div>
  </div>`;
}

// ---------------------------------------------------------------- pages
function Overview({ S, go }) {
  const runs = S.runs;
  const judged = runs.filter(r => r.status === 'done' && r.verdict !== 'n/a');
  const passRuns = judged.filter(r => r.verdict === 'pass').length;
  const passRate = judged.length ? Math.round(100 * passRuns / judged.length) : null;
  const accs = runs.filter(r => r.accuracy != null);
  const avgAcc = accs.length ? Math.round(accs.reduce((a, r) => a + r.accuracy, 0) / accs.length) : null;
  const steps = runs.reduce((a, r) => a + (r.judged || 0), 0);
  const today = runs.filter(r => (r.created_at || '').slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
  const kpis = [
    { k: 'Test runs', icon: 'flask', v: runs.length, d: `${today} today` },
    { k: 'Run pass rate', icon: 'target', v: passRate, unit: '%', d: `${passRuns} of ${judged.length} judged runs` },
    { k: 'Average step accuracy', icon: 'bars', v: avgAcc, unit: '%', d: `across ${accs.length} runs`, spark: accs.slice(0, 12).reverse().map(r => r.accuracy) },
    { k: 'Steps checked', icon: 'check', v: steps, d: `${S.scenarios.length} scenarios · ${S.agents.length} agents` },
  ];
  return html`<div className="page">
    <div className="hero">
      <div className="orb o1"></div><div className="orb o2"></div><div className="orb o3"></div>
      <div className="wave" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => html`<i key=${i} style=${{ '--i': i, '--amp': 30 + ((i * 37) % 70) }}></i>`)}</div>
      <h1>Test your voice agents before your customers talk to them</h1>
      <p>Run scripted conversations through the platform's Test via Chat and Test via Audio, and see which step went wrong.</p>
      <div className="row"><${Btn} kind="white lg" icon="play" onClick=${() => go('run')}>Start a test</${Btn}><${Btn} kind="ghost-dark lg" icon="list" onClick=${() => go('scenarios')}>Write a scenario</${Btn}></div>
    </div>
    ${!S.worker.browser_open && html`<div className="notice mt" style=${{ marginBottom: 16 }}><${I} n="info" /><div className="grow"><b>Log in once before your first test.</b> Click <b>Open browser</b> in the sidebar and sign in to the platform there, or copy the login you already have in your everyday Chrome.</div>
      <${ImportButton} /></div>`}
    <div className="grid g4 stagger">${kpis.map((x, i) => html`<${Kpi} key=${x.k} ...${x} i=${i} />`)}</div>
    <div className="grid g21 mt stagger">
      <div className="card" style=${{ '--i': 1 }}><h2>Accuracy per run</h2><p className="sub">Share of steps that matched, for the last 24 judged runs. Click a point to open the run.</p><${TrendChart} runs=${runs} /></div>
      <div style=${{ '--i': 2, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <${LiveCard} S=${S} onOpen=${(id) => go('run/' + id)} />
        <div className="card"><h2>Pass rate by scenario</h2><p className="sub">Runs where every step passed.</p><${ScenarioBars} runs=${runs} /></div>
      </div>
    </div>
    <div className="card mt"><div className="row"><div className="grow"><h2>Recent runs</h2></div><${Btn} icon="clock" onClick=${() => go('history')}>All runs</${Btn}></div>
      <${RunTable} runs=${runs.slice(0, 6)} go=${go} /></div>
  </div>`;
}
function ImportButton() { const open = useContext(ImportCtx); return html`<${Btn} kind="primary" icon="key" onClick=${open}>Use my Chrome login</${Btn}>`; }
function Kpi({ k, icon, v, unit, d, spark, i }) {
  const n = useCountUp(v);
  return html`<div className="card kpi" style=${{ '--i': i }}>
    <div className="k"><${I} n=${icon} />${k}</div>
    <div className="v">${v == null ? '–' : Math.round(n).toLocaleString('en-IN')}${v != null && unit && html`<small>${unit}</small>`}</div>
    <div className="d">${d}</div>${spark && html`<${Spark} data=${spark} />`}</div>`;
}
function RunTable({ runs, go }) {
  if (!runs.length) return html`<${Empty} icon="flask" title="No runs yet">Start your first test from the Run test page.</${Empty}>`;
  return html`<table className="t"><thead><tr><th>Scenario</th><th>Agent</th><th>Mode</th><th>Result</th><th>Accuracy</th><th>When</th></tr></thead>
    <tbody>${runs.map((r, i) => html`<tr key=${r.id} className="click" style=${{ '--i': i }} onClick=${() => go('run/' + r.id)}>
      <td><b>${r.scenario}</b>${r.suite && html`<div className="small muted">Suite: ${r.suite}</div>`}${r.conversation_id && html`<div className="small muted">${r.conversation_id.slice(0, 8)}…</div>`}</td>
      <td>${r.agent}</td><td><${Mode} m=${r.mode} /></td><td><${Pill} run=${r} /></td>
      <td>${r.accuracy == null ? html`<span className="muted">–</span>` : html`<div className="row" style=${{ gap: 8 }}><div className="scorebar"><i style=${{ width: r.accuracy + '%' }}></i></div><b>${r.accuracy}%</b></div>`}</td>
      <td className="muted small" title=${fmtTime(r.created_at)}>${ago(r.created_at)}</td></tr>`)}</tbody></table>`;
}

function RunTest({ S, go }) {
  const toast = useContext(ToastCtx);
  const [agent, setAgent] = useState(() => (S.agents[0] || {}).id || '');
  const [mode, setMode] = useState('chat');
  const [sel, setSel] = useState([]);
  const [repeat, setRepeat] = useState(1);
  const [busy, setBusy] = useState(false);
  const [suiteId, setSuiteId] = useState('');
  const [q, setQ] = useState('');
  const suites = S.suites || [];
  const suite = suites.find(x => x.id === suiteId);
  const sameAsSuite = suite && suite.scenario_ids.length === sel.length && suite.scenario_ids.every(x => sel.includes(x));
  const loadSuite = (id) => {
    setSuiteId(id);
    const su = suites.find(x => x.id === id);
    if (!su) return;
    setSel(su.scenario_ids.filter(x => S.scenarios.some(s => s.id === x)));
    if (su.agent_id && S.agents.some(a => a.id === su.agent_id)) setAgent(su.agent_id);
    if (su.mode) setMode(su.mode);
  };
  const saveSuite = async (asNew) => {
    let name = suite && !asNew ? suite.name : prompt('Name for this suite', '');
    if (!name || !name.trim()) return;
    try {
      const body = { ...(suite && !asNew ? suite : {}), id: suite && !asNew ? suite.id : null, name, scenario_ids: sel, agent_id: agent, mode };
      const x = await api('POST', '/api/suites', body);
      setSuiteId(x.id); toast(asNew || !suite ? `Suite "${x.name}" saved` : `Suite "${x.name}" updated`, 'check');
    } catch (e) { toast(e.message, 'x'); }
  };
  const shown = S.scenarios.filter(s => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => { if (!agent && S.agents[0]) setAgent(S.agents[0].id); }, [S.agents.length]);
  const toggle = (id) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const start = async () => {
    setBusy(true);
    try {
      const r = await api('POST', '/api/runs', sameAsSuite ? { suite_id: suite.id, agent_id: agent, mode, repeat } : { agent_id: agent, mode, scenario_ids: sel, repeat });
      toast(`${r.created.length} run${r.created.length > 1 ? 's' : ''} queued`, 'check');
      go('run/' + r.created[0]);
    } catch (e) { toast(e.message, 'x'); } finally { setBusy(false); }
  };
  const total = sel.length * repeat;
  return html`<div className="page">
    <div className="ph"><div><h1>Run a test</h1><p>Pick an agent, a mode and the scenarios to run. Runs go one at a time.</p></div></div>
    ${!S.agents.length && html`<div className="notice warn" style=${{ marginBottom: 16 }}><${I} n="info" /><div>Add an agent link first on the <a href="#agents">PaaS links</a> page.</div></div>`}
    <div className="grid g12 stagger">
      <div className="card" style=${{ '--i': 0 }}>
        <label className="l">Agent</label>
        <select className="in" value=${agent} onChange=${e => setAgent(e.target.value)}>${S.agents.map(a => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select>
        <label className="l mt2">Mode</label>
        <${Seg} value=${mode} onChange=${setMode} options=${[{ value: 'chat', label: 'Text chat', icon: 'chat' }, { value: 'voice', label: 'Voice call', icon: 'mic' }]} />
        <div className="hint">${mode === 'chat' ? 'Types each caller answer into Test via Chat.' : 'Speaks each answer into Test via Audio and records the agent. Calls pause 11 PM to 9 AM.'}</div>
        ${mode === 'voice' && S.settings.stt === 'gemini' && !S.settings.gemini_api_key_set && html`<div className="notice warn mt"><${I} n="info" /><div>No Gemini key is set, so voice turns will be saved as audio but not judged. Add one in Settings.</div></div>`}
        <label className="l mt2">Repeat each scenario</label>
        <div className="stepper"><button onClick=${() => setRepeat(r => Math.max(1, r - 1))}>−</button><span>${repeat}</span><button onClick=${() => setRepeat(r => Math.min(20, r + 1))}>+</button></div>
        <div className="mt2"><${Btn} kind="primary lg" icon="play" disabled=${busy || !agent || !sel.length} onClick=${start} style=${{ width: '100%', justifyContent: 'center' }}>
          ${busy ? 'Queuing…' : total ? (sameAsSuite ? `Run suite (${total} run${total > 1 ? 's' : ''})` : `Start ${total} run${total > 1 ? 's' : ''}`) : 'Pick a scenario'}</${Btn}></div>
      </div>
      <div className="card" style=${{ '--i': 1 }}>
        <div className="row" style=${{ marginBottom: 12 }}>
          <div className="grow"><label className="l">Suite</label>
            <select className="in" value=${suiteId} onChange=${e => loadSuite(e.target.value)}><option value="">No suite: pick scenarios below</option>${suites.map(s => html`<option key=${s.id} value=${s.id}>${s.name} (${s.scenario_ids.length})</option>`)}</select></div>
          <div className="row" style=${{ alignSelf: 'flex-end', gap: 8 }}>
            ${suite && !sameAsSuite && html`<${Btn} kind="primary" icon="check" disabled=${!sel.length} onClick=${() => saveSuite(false)}>Update suite</${Btn}>`}
            <${Btn} icon="layers" disabled=${!sel.length} onClick=${() => saveSuite(true)}>Save as new suite</${Btn}></div></div>
        ${suite && html`<div className="hint" style=${{ marginBottom: 12 }}>${sameAsSuite ? `Running suite "${suite.name}". Change the ticks below, then "Update suite" to save them into it.` : 'The ticks differ from the suite. Update it to keep this selection, or run as is.'}</div>`}
        <div className="row"><div className="grow"><h2>Scenarios</h2><p className="sub">${sel.length} selected</p></div>
          <input className="in" style=${{ width: 200 }} placeholder="Filter scenarios" value=${q} onInput=${e => setQ(e.target.value)} />
          <${Btn} onClick=${() => { const ids = shown.map(s => s.id); const all = ids.length && ids.every(x => sel.includes(x)); setSel(s => all ? s.filter(x => !ids.includes(x)) : [...new Set([...s, ...ids])]); }}>${shown.length && shown.every(s => sel.includes(s.id)) ? 'Clear' : q ? 'Select shown' : 'Select all'}</${Btn}></div>
        ${S.scenarios.length ? html`<div className="grid g2 stagger">${shown.map((s, i) => html`<div key=${s.id} className=${'pick' + (sel.includes(s.id) ? ' on' : '')} style=${{ '--i': i }} onClick=${() => toggle(s.id)}>
          <span className="check"><${I} n="check" /></span><div className="n">${s.name}</div>
          <div className="m">${s.steps.length} step${s.steps.length === 1 ? '' : 's'}${s.notes ? ' · ' + s.notes : ''}</div>
          <div className="small muted mt" style=${{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>First line: ${(s.steps[0] && s.steps[0].expected[0]) || '–'}</div></div>`)}</div>`
          : html`<${Empty} icon="list" title="No scenarios yet"><div className="mt"><${Btn} kind="primary" icon="plus" onClick=${() => go('scenarios')}>Write one</${Btn}></div></${Empty}>`}
      </div>
    </div>
  </div>`;
}

function RunDetail({ id, S, go }) {
  const toast = useContext(ToastCtx);
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const logRef = useRef(null);
  useEffect(() => {
    let on = true, h;
    const load = async () => {
      try { const x = await api('GET', '/api/runs/' + id); if (!on) return; setR(prev => JSON.stringify(prev) === JSON.stringify(x) ? prev : x); if (LIVE.includes(x.status)) h = setTimeout(load, 1200); }
      catch (e) { on && setErr(e.message); }
    };
    load();
    return () => { on = false; clearTimeout(h); };
  }, [id]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [r && (r.log || []).length]);
  if (err) return html`<div className="page"><${Empty} icon="x" title="Run not found">${err}</${Empty}></div>`;
  if (!r) return html`<div className="page"><div className="skel" style=${{ height: 140, marginBottom: 16 }}></div><div className="skel" style=${{ height: 320 }}></div></div>`;
  const live = LIVE.includes(r.status);
  const steps = r.steps || [];
  const pending = live ? r.scenario.steps.slice(steps.length) : [];
  // Live totals from the steps judged so far (the run's own totals are written when it ends).
  const nPass = steps.filter(x => x.passed === true).length, nJudged = steps.filter(x => x.passed === true || x.passed === false).length;
  const acc = r.accuracy ?? (nJudged ? Math.round(100 * nPass / nJudged) : null);
  const callHistory = r.agent.url ? r.agent.url.replace(/\/$/, '') + '/call-history' : '';
  const act = async (fn, msg) => { try { await fn(); msg && toast(msg, 'check'); } catch (e) { toast(e.message, 'x'); } };
  return html`<div className="page">
    <div className="ph"><div><div className="row" style=${{ gap: 12 }}><h1>${r.scenario.name}</h1><${Pill} run=${r} /></div>
      <p>${r.agent.name} · <${Mode} m=${r.mode} /> · ${fmtTime(r.created_at)} · threshold ${r.threshold} · ${r.judge} judge</p></div>
      <div className="actions">
        ${live ? html`<${Btn} kind="danger" icon="stop" onClick=${() => act(() => api('POST', `/api/runs/${r.id}/cancel`), 'Cancelling…')}>Cancel</${Btn}>`
        : html`<${Btn} kind="primary" icon="refresh" onClick=${() => act(async () => { const x = await api('POST', '/api/runs', { agent_id: r.agent.id, mode: r.mode, scenario_ids: [r.scenario.id] }); go('run/' + x.created[0]); }, 'Run queued')}>Run again</${Btn}>
          <${Btn} icon="trash" onClick=${() => confirm('Delete this run and its audio from the list?') && act(async () => { await api('DELETE', '/api/runs/' + r.id); go('history'); }, 'Run deleted')}>Delete</${Btn}>`}
      </div></div>
    ${r.error && html`<div className="notice warn" style=${{ marginBottom: 16 }}><${I} n="info" /><div>${r.error}</div></div>`}
    <div className="grid g3 stagger">
      <div className="card row" style=${{ '--i': 0, gap: 20 }}><${Ring} value=${acc} label="accuracy" />
        <div><div className="muted small">Steps passed</div><div style=${{ fontSize: 26, fontWeight: 800 }}>${nPass}<span className="muted" style=${{ fontSize: 16 }}> / ${nJudged}</span></div>
          <div className="small muted">${r.scenario.steps.length} steps in scenario</div></div></div>
      <div className="card" style=${{ '--i': 1 }}><div className="muted small">Verdict</div>
        <div style=${{ fontSize: 22, fontWeight: 800, margin: '4px 0 6px' }}>${live ? 'In progress' : r.verdict === 'pass' ? 'Every step matched' : r.verdict === 'fail' ? 'At least one step failed' : r.status === 'error' ? 'Run stopped' : 'Not judged'}</div>
        <div className="small muted">${r.started_at ? 'Started ' + fmtTime(r.started_at) : 'Waiting in queue'}${r.finished_at ? ' · finished ' + fmtTime(r.finished_at).slice(11) : ''}</div></div>
      <div className="card" style=${{ '--i': 2 }}><div className="muted small">Conversation ID</div>
        ${r.conversation_id ? html`<div style=${{ margin: '6px 0' }}><code>${r.conversation_id}</code></div><a href=${callHistory} target="_blank">Open the platform's call history ↗</a>`
        : html`<div className="small muted" style=${{ marginTop: 6 }}>${r.mode === 'chat' ? 'Chat runs have no conversation ID.' : 'Shown once the call connects.'}</div>`}</div>
    </div>
    <div className="grid g21 mt">
      <div className="card"><h2>Step by step</h2><p className="sub">What the agent should have said, what it said, and what the test caller answered.</p>
        <div className="timeline">
          ${steps.map((st, i) => html`<${StepItem} key=${i} st=${st} i=${i} runId=${r.id} live=${live} />`)}
          ${pending.map((st, j) => html`<div key=${'p' + j} className=${'tl' + (j === 0 ? ' wait' : '')} style=${{ '--i': j }}><span className="node">${steps.length + j + 1}</span>
            <div className="box" style=${{ opacity: j === 0 ? 1 : .55 }}><div className="cap">${j === 0 ? 'Waiting for the agent…' : 'Coming up'}</div>${st.expected[0] || '–'}</div></div>`)}
          ${!steps.length && !pending.length && html`<${Empty} icon="list" title="No steps recorded" />`}
        </div></div>
      <div style=${{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card"><h2>Conversation</h2><p className="sub">${r.mode === 'voice' ? 'Agent turns include the recorded audio.' : 'As it appeared in the chat panel.'}</p>
          <div className="chat">${(r.transcript || []).map((t, i) => html`<div key=${i} className=${'bub ' + t.role} style=${{ '--i': i }}><div className="who">${t.role === 'bot' ? 'Agent' : 'Test caller'}${t.closing ? ' · closing line' : ''}</div>
            ${t.text == null ? html`<i style=${{ opacity: .7 }}>${live ? 'transcribing…' : 'audio only'}</i>` : t.text || html`<i style=${{ opacity: .7 }}>(nothing)</i>`}
            ${t.audio && html`<audio controls preload="none" src=${`/api/runs/${r.id}/files/${t.audio}`}></audio>`}</div>`)}
            ${!(r.transcript || []).length && html`<div className="muted small">Nothing yet.</div>`}</div></div>
        <div className="card"><h2>Log</h2><div className="console mt" ref=${logRef}>${(r.log || []).map((l, i) => html`<div key=${i} className=${'ln' + (/ERROR|failed|Could not/.test(l) ? ' err' : '')}>${l}</div>`)}${!(r.log || []).length && 'Waiting to start…'}</div></div>
      </div>
    </div>
  </div>`;
}
function StepItem({ st, i, runId, live }) {
  const mounted = useMounted(100);
  const cls = st.passed === true ? 'pass' : st.passed === false ? 'fail' : '';
  return html`<div className=${'tl ' + cls} style=${{ '--i': i }}><span className="node">${st.passed === true ? '✓' : st.passed === false ? '✕' : i + 1}</span>
    <div className="box"><div className="cols">
      <div className="exp"><div className="cap">Expected (any of)</div>${(st.expected || []).map((e, k) => html`<div key=${k}>${e}</div>`)}${!(st.expected || []).length && html`<span className="muted">–</span>`}</div>
      <div><div className="cap">Agent said</div><div className="said">${st.bot == null ? html`<span className="muted">${live ? 'Transcribing…' : 'Audio only'}</span>` : st.bot || html`<span className="muted">(nothing)</span>`}</div>
        ${st.audio && html`<audio controls preload="none" src=${`/api/runs/${runId}/files/${st.audio}`} style=${{ height: 30, marginTop: 6, maxWidth: '100%' }}></audio>`}</div>
    </div>
    <div className="foot"><${Pill} step=${st} />${st.score != null && html`<div className="scorebar"><i style=${{ width: (mounted ? st.score : 0) + '%' }}></i></div><b style=${{ color: 'var(--ink)' }}>${st.score}/100</b>`}
      <span className="grow">${st.reason || st.note || ''}</span>${st.reply && html`<span>Caller: <b style=${{ color: 'var(--ink)' }}>${st.reply}</b></span>`}</div></div></div>`;
}

function Scenarios({ S, reload }) {
  const toast = useContext(ToastCtx);
  const blank = () => ({ id: null, name: '', notes: '', agent_id: '', steps: [{ expected: '', reply: '' }] });
  const toEdit = (s) => ({ ...s, steps: s.steps.map(x => ({ expected: x.expected.join('\n'), reply: x.reply, optional: !!x.optional, _k: Math.random() })) });
  const [cur, setCur] = useState(() => S.scenarios[0] ? toEdit(S.scenarios[0]) : blank());
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef(null);
  const set = (patch) => { setCur(c => ({ ...c, ...patch })); setDirty(true); };
  const setStep = (i, patch) => set({ steps: cur.steps.map((s, k) => k === i ? { ...s, ...patch } : s) });
  const move = (i, d) => { const s = [...cur.steps]; const j = i + d; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; set({ steps: s }); };
  const open = (s) => { if (dirty && !confirm('Discard unsaved changes?')) return; setCur(s ? toEdit(s) : blank()); setDirty(false); };
  const save = async () => {
    try {
      const body = { id: cur.id, name: cur.name, notes: cur.notes, agent_id: cur.agent_id, steps: cur.steps.map(s => ({ expected: s.expected, reply: s.reply, optional: !!s.optional })) };
      const sc = await api('POST', '/api/scenarios', body); setCur(toEdit(sc)); setDirty(false); toast('Scenario saved', 'check'); reload();
    } catch (e) { toast(e.message, 'x'); }
  };
  const del = async () => {
    if (!cur.id) return open(null);
    if (!confirm(`Delete scenario "${cur.name}"? Its past runs stay in History.`)) return;
    await api('DELETE', '/api/scenarios/' + cur.id); toast('Scenario deleted', 'trash'); setCur(blank()); setDirty(false); reload();
  };
  const doImport = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const r = await api('POST', '/api/import', JSON.parse(await f.text())); toast(`Imported ${r.imported} item(s)` + (r.suites && r.suites.length ? ` and suite "${r.suites.join(', ')}"` : ''), 'check'); reload(); } catch (err) { toast('Import failed: ' + err.message, 'x'); }
    e.target.value = '';
  };
  return html`<div className="page">
    <div className="ph"><div><h1>Scenarios</h1><p>Each scenario is a scripted call: what the agent should say at each step, and what the caller answers.</p></div>
      <div className="actions"><${Btn} icon="upload" onClick=${() => fileRef.current.click()}>Import</${Btn}><input type="file" accept=".json" hidden ref=${fileRef} onChange=${doImport} />
        <a className="btn" href="/api/export"><${I} n="download" />Export</a><${Btn} kind="primary" icon="plus" onClick=${() => open(null)}>New scenario</${Btn}></div></div>
    <div className="grid g12">
      <div className="card slist">${S.scenarios.length ? S.scenarios.map((s, i) => html`<div key=${s.id} className=${'item' + (cur.id === s.id ? ' on' : '')} style=${{ animation: `rise .4s ${i * 40}ms both` }} onClick=${() => open(s)}>
        <${I} n="list" /><b style=${{ fontWeight: 600 }}>${s.name}</b><span className="c">${s.steps.length} steps</span></div>`) : html`<div className="muted small" style=${{ padding: 8 }}>No scenarios yet. Fill in the form to create one.</div>`}</div>
      <div className="card" key=${cur.id || 'new'} style=${{ animation: 'pageIn .35s both' }}>
        <div className="grid g2">
          <div><label className="l">Scenario name</label><input className="in" value=${cur.name} placeholder="e.g. Seller says busy" onInput=${e => set({ name: e.target.value })} /></div>
          <div><label className="l">Default agent (optional)</label><select className="in" value=${cur.agent_id || ''} onChange=${e => set({ agent_id: e.target.value })}><option value="">None</option>${S.agents.map(a => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select></div>
        </div>
        <div className="mt"><label className="l">What this scenario checks</label><input className="in" value=${cur.notes || ''} placeholder="e.g. The agent offers a callback when the caller is busy" onInput=${e => set({ notes: e.target.value })} /></div>
        <div className="notice mt"><${I} n="info" /><div>The agent speaks first. Put one accepted version of the agent's line per row; any one of them passes. Leave the last caller answer empty to stop after the agent's last line.</div></div>
        <div className="mt2">${cur.steps.map((st, i) => html`<div className="stepcard" key=${st._k || i}>
          <div className="num">${i + 1}</div>
          <div><label className="l">Agent should say</label><textarea className="in" value=${st.expected} placeholder="kya meri baat Aryan ji se ho rahi hai" onInput=${e => setStep(i, { expected: e.target.value })}></textarea></div>
          <div><label className="l">Caller answers</label><textarea className="in" value=${st.reply} placeholder="haan ji, boliye" onInput=${e => setStep(i, { reply: e.target.value })}></textarea>
            <label className="small muted" style=${{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, cursor: 'pointer' }} title="Use for a line the agent says only sometimes, such as a re-ask. In chat mode the step is skipped when the agent goes straight to the next step's line."><input type="checkbox" checked=${!!st.optional} onChange=${e => setStep(i, { optional: e.target.checked })} />Optional (agent may skip this line)</label></div>
          <div className="tools"><button title="Move up" onClick=${() => move(i, -1)}><${I} n="up" /></button><button title="Move down" onClick=${() => move(i, 1)}><${I} n="down" /></button>
            <button title="Remove step" onClick=${() => set({ steps: cur.steps.filter((_, k) => k !== i) })}><${I} n="trash" /></button></div></div>`)}</div>
        <div className="row"><${Btn} icon="plus" onClick=${() => set({ steps: [...cur.steps, { expected: '', reply: '', _k: Math.random() }] })}>Add step</${Btn}><span className="grow"></span>
          ${cur.id && html`<${Btn} icon="trash" onClick=${del}>Delete</${Btn}>`}<${Btn} kind="primary" icon="check" onClick=${save}>${dirty ? 'Save scenario' : 'Saved'}</${Btn}></div>
      </div>
    </div>
  </div>`;
}

function Suites({ S, reload, go }) {
  const toast = useContext(ToastCtx);
  const suites = S.suites || [];
  const blank = () => ({ id: null, name: '', notes: '', agent_id: '', mode: 'chat', scenario_ids: [] });
  const [cur, setCur] = useState(() => suites[0] ? { ...suites[0] } : blank());
  const [dirty, setDirty] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const set = (patch) => { setCur(c => ({ ...c, ...patch })); setDirty(true); };
  const open = (s) => { if (dirty && !confirm('Discard unsaved changes?')) return; setCur(s ? { ...s } : blank()); setDirty(false); };
  const upload = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const body = JSON.parse(await f.text());
      if (!body.suite && !(body.suites || []).length) {
        if (!(body.scenarios || []).length) throw new Error('the file has no scenarios');
        const name = prompt(`Name for the suite of these ${body.scenarios.length} scenarios`, f.name.replace(/\.json$/i, '').replace(/[_-]+/g, ' '));
        if (!name || !name.trim()) return;
        body.suite = { name: name.trim() };
      }
      const r = await api('POST', '/api/import', body);
      const s = await reload();
      toast(`Suite "${r.suites.join(', ')}" added with ${r.imported - r.suites.length} scenario(s)`, 'check');
      const made = s && s.suites.filter(x => r.suites.includes(x.name)).pop();
      if (made) { setCur({ ...made }); setDirty(false); }
    } catch (err) { toast('Upload failed: ' + err.message, 'x'); }
  };
  const toggle = (id) => set({ scenario_ids: cur.scenario_ids.includes(id) ? cur.scenario_ids.filter(x => x !== id) : [...cur.scenario_ids, id] });
  const shown = S.scenarios.filter(s => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  const allShown = shown.length && shown.every(s => cur.scenario_ids.includes(s.id));
  const save = async () => {
    try { const x = await api('POST', '/api/suites', cur); setCur({ ...x }); setDirty(false); toast('Suite saved', 'check'); reload(); return x; }
    catch (e) { toast(e.message, 'x'); return null; }
  };
  const del = async () => {
    if (!cur.id) return open(null);
    if (!confirm(`Delete suite "${cur.name}"? Its scenarios and past runs are kept.`)) return;
    await api('DELETE', '/api/suites/' + cur.id); toast('Suite deleted', 'trash'); setCur(blank()); setDirty(false); reload();
  };
  const run = async () => {
    setBusy(true);
    try {
      const x = dirty || !cur.id ? await save() : cur;
      if (!x) return;
      const agent = x.agent_id || (S.agents[0] || {}).id;
      const r = await api('POST', '/api/runs', { suite_id: x.id, agent_id: agent, mode: x.mode || 'chat' });
      toast(`${r.created.length} run${r.created.length > 1 ? 's' : ''} queued`, 'check'); go('run/' + r.created[0]);
    } catch (e) { toast(e.message, 'x'); } finally { setBusy(false); }
  };
  const lastRuns = (su) => {
    const rs = S.runs.filter(r => r.suite_id === su.id);
    if (!rs.length) return 'never run';
    const done = rs.slice(0, su.scenario_ids.length).filter(r => r.status === 'done' && r.verdict !== 'n/a');
    return `last: ${done.filter(r => r.verdict === 'pass').length}/${done.length} passed · ${ago(rs[0].created_at)}`;
  };
  return html`<div className="page">
    <div className="ph"><div><h1>Suites</h1><p>A suite is a saved set of scenarios. Keep it up to date and run the whole set with one click.</p></div>
      <div className="actions"><${Btn} icon="upload" onClick=${() => fileRef.current.click()}>Upload suite</${Btn}><input type="file" accept=".json" hidden ref=${fileRef} onChange=${upload} />
        ${cur.id && html`<a className="btn" href=${`/api/suites/${cur.id}/export`}><${I} n="download" />Download suite</a>`}
        <${Btn} kind="primary" icon="plus" onClick=${() => open(null)}>New suite</${Btn}></div></div>
    <div className="notice" style=${{ marginBottom: 16 }}><${I} n="info" /><div><b>Upload suite</b> takes one JSON file with many scenarios and adds them all as one suite. Pick the suite, then <b>Run suite</b> to test every scenario in it on the agent. Format: <code>{"suite": {"name": "Neha regression"}, "scenarios": [ ... ]}</code>. A plain scenario file works too: you are asked for a suite name.</div></div>
    <div className="grid g12">
      <div className="card slist">${suites.length ? suites.map((s, i) => html`<div key=${s.id} className=${'item' + (cur.id === s.id ? ' on' : '')} style=${{ animation: `rise .4s ${i * 40}ms both` }} onClick=${() => open(s)}>
        <${I} n="layers" /><div className="grow" style=${{ minWidth: 0 }}><b style=${{ fontWeight: 600 }}>${s.name}</b><div className="small muted">${lastRuns(s)}</div></div><span className="c">${s.scenario_ids.length}</span></div>`)
        : html`<div className="muted small" style=${{ padding: 8 }}>No suites yet. Name one on the right and tick its scenarios.</div>`}</div>
      <div className="card" key=${cur.id || 'new'} style=${{ animation: 'pageIn .35s both' }}>
        <div className="grid g2">
          <div><label className="l">Suite name</label><input className="in" value=${cur.name} placeholder="e.g. Bot A regression" onInput=${e => set({ name: e.target.value })} /></div>
          <div><label className="l">Agent</label><select className="in" value=${cur.agent_id || ''} onChange=${e => set({ agent_id: e.target.value })}><option value="">Pick when running</option>${S.agents.map(a => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select></div>
        </div>
        <div className="grid g2 mt">
          <div><label className="l">What this suite covers</label><input className="in" value=${cur.notes || ''} placeholder="e.g. Every flow of the Olympiad agent" onInput=${e => set({ notes: e.target.value })} /></div>
          <div><label className="l">Mode</label><${Seg} value=${cur.mode || 'chat'} onChange=${(m) => set({ mode: m })} options=${[{ value: 'chat', label: 'Text chat', icon: 'chat' }, { value: 'voice', label: 'Voice call', icon: 'mic' }]} /></div>
        </div>
        <div className="row mt2"><div className="grow"><h2>Scenarios in this suite</h2><p className="sub">${cur.scenario_ids.length} of ${S.scenarios.length} ticked</p></div>
          <input className="in" style=${{ width: 220 }} placeholder="Filter scenarios" value=${q} onInput=${e => setQ(e.target.value)} />
          <${Btn} onClick=${() => { const ids = shown.map(s => s.id); set({ scenario_ids: allShown ? cur.scenario_ids.filter(x => !ids.includes(x)) : [...new Set([...cur.scenario_ids, ...ids])] }); }}>${allShown ? 'Clear shown' : 'Tick shown'}</${Btn}></div>
        ${S.scenarios.length ? html`<div className="grid g2" style=${{ maxHeight: 480, overflow: 'auto', padding: 4 }}>${shown.map(s => html`<div key=${s.id} className=${'pick' + (cur.scenario_ids.includes(s.id) ? ' on' : '')} onClick=${() => toggle(s.id)}>
            <span className="check"><${I} n="check" /></span><div className="n" style=${{ paddingRight: 24 }}>${s.name}</div><div className="m">${s.steps.length} steps${s.notes ? ' · ' + s.notes : ''}</div></div>`)}</div>`
          : html`<${Empty} icon="list" title="No scenarios yet"><div className="mt"><${Btn} kind="primary" icon="plus" onClick=${() => go('scenarios')}>Write one</${Btn}></div></${Empty}>`}
        <div className="row mt2"><span className="grow"></span>
          ${cur.id && html`<${Btn} icon="trash" onClick=${del}>Delete</${Btn}>`}
          <${Btn} icon="check" onClick=${save}>${dirty || !cur.id ? 'Save suite' : 'Saved'}</${Btn}>
          <${Btn} kind="primary" icon="play" disabled=${busy || !cur.name.trim() || !cur.scenario_ids.length || !S.agents.length} onClick=${run}>${busy ? 'Queuing…' : `Run suite (${cur.scenario_ids.length})`}</${Btn}></div>
      </div>
    </div>
  </div>`;
}

function Agents({ S, reload }) {
  const toast = useContext(ToastCtx);
  const [name, setName] = useState(''); const [url, setUrl] = useState('');
  const add = async () => {
    try { await api('POST', '/api/agents', { name, url: url.trim() }); setName(''); setUrl(''); toast('Link added', 'check'); reload(); } catch (e) { toast(e.message, 'x'); }
  };
  const runsFor = (a) => S.runs.filter(r => r.agent_id === a.id);
  return html`<div className="page">
    <div className="ph"><div><h1>PaaS links</h1><p>The agent pages to test. The tester opens each page and uses its Test via Chat and Test via Audio buttons.</p></div></div>
    <div className="card stagger"><div className="grid" style=${{ gridTemplateColumns: '1fr 2fr auto', alignItems: 'end' }}>
      <div><label className="l">Name</label><input className="in" value=${name} placeholder="Neha, housing seller" onInput=${e => setName(e.target.value)} /></div>
      <div><label className="l">Agent link</label><input className="in" value=${url} placeholder="https://ai-platform.squadstack.ai/ai-agents/P5GJJXY4VH" onInput=${e => setUrl(e.target.value)} onKeyDown=${e => e.key === 'Enter' && add()} /></div>
      <${Btn} kind="primary" icon="plus" onClick=${add}>Add link</${Btn}></div></div>
    <div className="grid g2 mt stagger">${S.agents.map((a, i) => {
      const rs = runsFor(a), j = rs.filter(r => r.status === 'done' && r.verdict !== 'n/a'), p = j.filter(r => r.verdict === 'pass').length;
      return html`<div key=${a.id} className="card" style=${{ '--i': i }}>
        <div className="agent"><div className="av"><img src="/static/brand/logomark.png" alt="" /></div><div className="grow" style=${{ minWidth: 0 }}><b>${a.name}</b><div className="u">${a.url}</div></div></div>
        <div className="row mt small muted"><span>${rs.length} runs</span><span>·</span><span>${j.length ? Math.round(100 * p / j.length) + '% passed' : 'no judged runs'}</span></div>
        <div className="row mt"><${Btn} icon="ext" onClick=${async () => { await api('POST', '/api/browser/open', { url: a.url }); toast('Opening in the test browser…', 'globe'); }}>Open in test browser</${Btn}>
          <span className="grow"></span><${Btn} icon="trash" onClick=${async () => { if (confirm(`Remove "${a.name}"? Runs that used it are kept.`)) { await api('DELETE', '/api/agents/' + a.id); toast('Link removed', 'trash'); reload(); } }}>Remove</${Btn}></div></div>`;
    })}</div>
    ${!S.agents.length && html`<div className="card mt"><${Empty} icon="link" title="No agents yet">Paste an agent page from ai-platform.squadstack.ai above. To try the tester without the platform, use <code>${location.origin}/mock/agent/TEST</code>.</${Empty}></div>`}
  </div>`;
}

function History({ S, go }) {
  const [q, setQ] = useState(''); const [f, setF] = useState('all'); const [sc, setSc] = useState(''); const [su, setSu] = useState('');
  const runs = S.runs.filter(r =>
    (f === 'all' || (f === 'pass' && r.verdict === 'pass' && r.status === 'done') || (f === 'fail' && ((r.verdict === 'fail' && r.status === 'done') || r.status === 'error')) || (f === 'live' && LIVE.includes(r.status)) || (f === 'voice' && r.mode === 'voice') || (f === 'chat' && r.mode === 'chat'))
    && (!sc || r.scenario_id === sc) && (!su || r.suite_id === su)
    && (!q || `${r.scenario} ${r.agent} ${r.conversation_id || ''}`.toLowerCase().includes(q.toLowerCase())));
  const chips = [['all', 'All'], ['pass', 'Passed'], ['fail', 'Failed'], ['live', 'Running'], ['chat', 'Chat'], ['voice', 'Voice']];
  return html`<div className="page">
    <div className="ph"><div><h1>History</h1><p>${S.runs.length} runs. Click one to see each step, the conversation and the log.</p></div></div>
    <div className="card">
      <div className="row" style=${{ marginBottom: 12 }}>
        <div style=${{ position: 'relative', flex: '1 1 240px' }}><span style=${{ position: 'absolute', left: 11, top: 11, width: 16, height: 16, color: 'var(--ink-3)' }}><${I} n="search" /></span>
          <input className="in" style=${{ paddingLeft: 34 }} placeholder="Search scenario, agent or conversation ID" value=${q} onInput=${e => setQ(e.target.value)} /></div>
        <select className="in" style=${{ width: 220 }} value=${sc} onChange=${e => setSc(e.target.value)}><option value="">All scenarios</option>${S.scenarios.map(s => html`<option key=${s.id} value=${s.id}>${s.name}</option>`)}</select>
        ${(S.suites || []).length > 0 && html`<select className="in" style=${{ width: 200 }} value=${su} onChange=${e => setSu(e.target.value)}><option value="">All suites</option>${S.suites.map(s => html`<option key=${s.id} value=${s.id}>${s.name}</option>`)}</select>`}
      </div>
      <div className="chips" style=${{ marginBottom: 8 }}>${chips.map(([k, l]) => html`<button key=${k} className=${'chip' + (f === k ? ' on' : '')} onClick=${() => setF(k)}>${l}</button>`)}</div>
      <${RunTable} key=${f + sc + su + q} runs=${runs} go=${go} />
    </div>
  </div>`;
}

function Settings({ S, reload }) {
  const toast = useContext(ToastCtx);
  const [v, setV] = useState(() => ({ ...S.settings }));
  const set = (k) => (e) => setV(o => ({ ...o, [k]: e && e.target ? e.target.value : e }));
  const F = ({ k, label, type, hint, ...rest }) => html`<div><label className="l">${label}</label><input className="in" type=${type || 'text'} value=${v[k] ?? ''} onChange=${set(k)} ...${rest} />${hint && html`<div className="hint">${hint}</div>`}</div>`;
  const Sel = ({ k, label, opts }) => html`<div><label className="l">${label}</label><select className="in" value=${v[k]} onChange=${set(k)}>${opts.map(([a, b]) => html`<option key=${a} value=${a}>${b}</option>`)}</select></div>`;
  const save = async () => { try { const s = await api('POST', '/api/settings', v); setV({ ...s }); toast('Settings saved', 'check'); reload(); } catch (e) { toast(e.message, 'x'); } };
  const dump = async () => { try { const r = await api('POST', '/api/debug/dump', { agent_id: v._dump || (S.agents[0] || {}).id }); toast('Saving page dump to ' + r.out, 'download'); } catch (e) { toast(e.message, 'x'); } };
  return html`<div className="page">
    <div className="ph"><div><h1>Settings</h1><p>Judging, voice and the platform selectors. Keys are stored on this computer only.</p></div><div className="actions"><${Btn} kind="primary" icon="check" onClick=${save}>Save settings</${Btn}></div></div>
    <div className="grid g2 stagger">
      <div className="card" style=${{ '--i': 0 }}><h2>Judging</h2><p className="sub">How each agent line is compared with the expected one.</p>
        <div className="grid g2">
          ${Sel({ k: 'judge', label: 'Judge', opts: [['hybrid', 'Fuzzy, then Gemini if unsure (recommended)'], ['fuzzy', 'Fuzzy match only (offline)'], ['gemini', 'Gemini for every step (matches meaning)']] })}
          <div><label className="l">Strictness: ${v.threshold}</label><input type="range" min="0" max="100" step="5" value=${v.threshold} onInput=${set('threshold')} style=${{ width: '100%', accentColor: '#6F39F5' }} /><div className="hint">A step passes at this score or higher.</div></div>
          ${F({ k: 'gemini_api_key', label: `Gemini API key ${S.settings.gemini_api_key_set ? '(saved)' : '(not set)'}`, type: 'password', placeholder: 'Leave empty to keep the saved key' })}
          ${F({ k: 'gemini_model', label: 'Gemini model' })}
        </div></div>
      <div className="card" style=${{ '--i': 1 }}><h2>Voice</h2><p className="sub">The test caller's voice and how agent turns are detected.</p>
        <div className="grid g2">
          ${Sel({ k: 'stt', label: 'Agent speech to text', opts: [['gemini', 'Gemini'], ['whisper', 'faster-whisper (local)'], ['none', 'Off (audio only)']] })}
          ${Sel({ k: 'tts', label: 'Caller voice', opts: [['macos', 'macOS say (free)'], ['elevenlabs', 'ElevenLabs']] })}
          ${F({ k: 'macos_voice', label: 'macOS voice' })}
          ${F({ k: 'elevenlabs_api_key', label: `ElevenLabs key ${S.settings.elevenlabs_api_key_set ? '(saved)' : '(not set)'}`, type: 'password', placeholder: 'Leave empty to keep' })}
          ${F({ k: 'voice_silence_ms', label: 'Agent turn ends after silence (ms)', type: 'number' })}
          ${F({ k: 'voice_turn_timeout_s', label: 'Wait for agent to start (s)', type: 'number' })}
          ${F({ k: 'voice_max_turn_s', label: 'Longest agent turn (s)', type: 'number' })}
          ${F({ k: 'voice_level_threshold', label: 'Speech level threshold', type: 'number', step: '0.001' })}
        </div></div>
      <div className="card" style=${{ '--i': 2 }}><h2>Chat</h2><p className="sub">When a chat reply counts as finished, and text to ignore.</p>
        <div className="grid g2">
          ${F({ k: 'chat_settle_ms', label: 'Reply is done after no change for (ms)', type: 'number' })}
          ${F({ k: 'chat_reply_timeout_s', label: 'Reply timeout (s)', type: 'number' })}
        </div>
        <div className="mt">${F({ k: 'chat_ignore_regex', label: 'Ignore lines matching (regex)' })}</div>
        <div className="mt"><label className="l">Panel lines that are never agent text (one per line)</label><textarea className="in" value=${v.chat_ignore_lines} onChange=${set('chat_ignore_lines')}></textarea></div></div>
      <div className="card" style=${{ '--i': 3 }}><h2>Platform selectors</h2><p className="sub">Change only if the platform page changes.</p>
        <div className="grid g2">
          ${F({ k: 'platform_url', label: 'Platform login URL' })}${F({ k: 'sel_chat_button', label: 'Test via Chat button' })}
          ${F({ k: 'sel_audio_button', label: 'Test via Audio button' })}${F({ k: 'sel_chat_input', label: 'Chat message box' })}
          ${F({ k: 'sel_chat_panel_text', label: 'Chat panel title' })}${F({ k: 'sel_end_call', label: 'End Call button' })}
        </div>
        <div className="row mt2" style=${{ gap: 20 }}><${Switch} on=${!!v.headless} onChange=${set('headless')}>Headless browser</${Switch}><${Switch} on=${!!v.keep_tab_open} onChange=${set('keep_tab_open')}>Keep test tab open</${Switch}></div>
        <div className="row mt2"><select className="in" style=${{ width: 200 }} value=${v._dump || ''} onChange=${set('_dump')}>${S.agents.map(a => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select>
          <${Btn} icon="download" onClick=${dump} disabled=${!S.agents.length}>Dump page for debugging</${Btn}>
          <${Btn} icon="x" onClick=${async () => { await api('POST', '/api/browser/close'); toast('Closing the test browser', 'x'); }}>Close browser</${Btn}></div></div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- copy login from the user's Chrome
const ImportCtx = createContext(() => {});
function ImportLogin({ S, onClose, reload }) {
  const toast = useContext(ToastCtx);
  const [info, setInfo] = useState(null);
  const [pick, setPick] = useState('');
  const [domains, setDomains] = useState(S.settings.import_domains || 'squadstack.ai, google.com');
  const [started, setStarted] = useState(false);
  useEffect(() => { api('GET', '/api/chrome-profiles').then(x => { setInfo(x); if (x.profiles[0]) setPick(x.profiles[0].dir); }).catch(e => setInfo({ profiles: [], error: e.message })); }, []);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const imp = (S.worker && S.worker.import) || {};
  const state = started ? imp.state : '';
  const go = async () => {
    try {
      await api('POST', '/api/settings', { import_domains: domains });
      await api('POST', '/api/browser/import', { profile_dir: pick });
      setStarted(true); reload();
    } catch (e) { toast(e.message, 'x'); }
  };
  return html`<div className="scrim" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <div className="modal" role="dialog" aria-modal="true" aria-label="Use my Chrome login">
      <div className="mh"><div className="agent"><div className="av"><${I} n="key" /></div></div>
        <div className="grow"><h2>Use the login from your Chrome</h2><p>Copies your platform login from your everyday Chrome into the tester's browser, so you don't have to sign in again.</p></div>
        <button className="btn icon" onClick=${onClose} aria-label="Close"><${I} n="x" /></button></div>
      <div className="mb">
        ${state === 'done' ? html`<div className="notice"><${I} n="check" /><div><b>Login copied.</b> ${imp.message}<br />Open the browser to check you're signed in. If the platform still asks you to log in, sign in once in that window.</div></div>`
        : state === 'error' ? html`<div className="notice warn"><${I} n="info" /><div><b>Copy failed.</b> ${imp.message}</div></div>`
        : state ? html`<div className="row" style=${{ padding: '20px 0' }}><span className="spin"></span><b>Copying your login…</b><span className="muted small">The tester's browser closes for a moment.</span></div>`
        : html`
          ${!info ? html`<div className="skel" style=${{ height: 120 }}></div>`
          : info.error ? html`<div className="notice warn"><${I} n="info" /><div>${info.error}</div></div>`
          : html`<label className="l">Which Chrome profile are you signed in with?</label>
            <div className="grid" style=${{ gap: 8 }}>${info.profiles.map((p, i) => html`<div key=${p.dir} className=${'pick' + (pick === p.dir ? ' on' : '')} style=${{ animation: `rise .4s ${i * 50}ms both` }} onClick=${() => setPick(p.dir)}>
              <span className="check"><${I} n="check" /></span><div className="n">${p.name}</div><div className="m">${p.email || 'not signed in to Chrome'} · ${p.dir}</div></div>`)}</div>`}
          <label className="l mt2">Copy the login for these sites</label>
          <input className="in" value=${domains} onInput=${e => setDomains(e.target.value)} />
          <div className="hint">Comma-separated. Subdomains are included, so squadstack.ai covers ai-platform.squadstack.ai.</div>
          <div className="notice mt"><${I} n="info" /><div>
            <b>What gets copied:</b> cookies and saved site data for the sites above, plus Chrome's shared site-storage files.
            <b> Not copied:</b> passwords, history, bookmarks, autofill or other sites' cookies. The copy stays in <code>browser_profile/</code> on this computer.
            <br />Google may sign the copied session out. If so, sign in once in the tester's window. If your Chrome is open, that's fine; if the copy fails, quit Chrome and try again.</div></div>`}
      </div>
      <div className="mf">
        ${state === 'done' ? html`<${Btn} onClick=${onClose}>Close</${Btn}><${Btn} kind="primary" icon="globe" onClick=${async () => { await api('POST', '/api/browser/open', {}); onClose(); }}>Open browser</${Btn}>`
        : state === 'error' ? html`<${Btn} onClick=${onClose}>Close</${Btn}><${Btn} kind="primary" icon="refresh" onClick=${() => setStarted(false)}>Try again</${Btn}>`
        : state ? null
        : html`<${Btn} onClick=${onClose}>Cancel</${Btn}><${Btn} kind="primary" icon="key" disabled=${!pick || !domains.trim()} onClick=${go}>Copy login</${Btn}>`}
      </div>
    </div></div>`;
}

// ---------------------------------------------------------------- shell
const NAV = [['overview', 'Overview', 'home'], ['run', 'Run test', 'play'], ['scenarios', 'Scenarios', 'list'], ['suites', 'Suites', 'layers'], ['agents', 'PaaS links', 'link'], ['history', 'History', 'clock'], ['settings', 'Settings', 'gear']];
function Sidebar({ S, route, go }) {
  const toast = useContext(ToastCtx);
  const openImport = useContext(ImportCtx);
  const w = S.worker || {};
  const running = S.runs.filter(r => LIVE.includes(r.status)).length;
  const status = w.current_run ? 'Running a test' : w.status && w.status !== 'idle' ? w.status : w.browser_open ? 'Ready. Logged-in window is open.' : 'Not open yet';
  return html`<aside className="side"><div className="glow"></div>
    <img className="logo" src="/static/brand/logo-white-on-dark.png" alt="SquadStack.ai" />
    <nav className="nav">${NAV.map(([k, l, ic]) => html`<button key=${k} className=${(k === 'run' ? route === 'run' : route.split('/')[0] === k) || (k === 'history' && route.startsWith('run/')) ? 'on' : ''} onClick=${() => go(k)}>
      <${I} n=${ic} />${l}${k === 'history' && running > 0 && html`<span className="badge">${running}</span>`}</button>`)}</nav>
    <div className="foot"><div className="bcard">
      <div className="t"><span className=${'dot' + (w.browser_open ? ' on light' : '')}></span>Test browser</div>
      <div className="s">${status}</div>
      ${w.last_error && html`<div className="small" style=${{ color: 'var(--orange-tint)', marginBottom: 8 }} title=${w.last_error}>Last error: ${w.last_error.slice(0, 60)}</div>`}
      <${Btn} kind="white" icon="globe" onClick=${async () => { await api('POST', '/api/browser/open', {}); toast('Opening Chrome. Log in there, then come back.', 'globe'); }}>${w.browser_open ? 'Bring to front' : 'Open browser / log in'}</${Btn}>
      <button className="linkbtn" onClick=${openImport}>Use the login from my Chrome</button>
    </div><div className="small" style=${{ color: 'rgba(255,255,255,.5)', margin: '12px 4px 0' }}>Voice Bot Tester · <a href="/classic" style=${{ color: 'var(--pale-lucid)' }}>classic view</a></div></div>
  </aside>`;
}

function App() {
  const [S, setS] = useState(null);
  const [route, setRoute] = useState(() => location.hash.slice(1) || 'overview');
  const [toasts, setToasts] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const tick = useRef(0);
  const toast = useCallback((msg, icon) => {
    const id = Math.random();
    setToasts(t => [...t, { id, msg, icon }]);
    setTimeout(() => setToasts(t => t.map(x => x.id === id ? { ...x, out: true } : x)), 3400);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3750);
  }, []);
  const reload = useCallback(async () => {
    try { const s = await api('GET', '/api/state'); tick.current++; s.tick = tick.current; setS(s); return s; } catch (e) { return null; }
  }, []);
  useEffect(() => {
    let h, on = true;
    const loop = async () => { const s = await reload(); if (on) h = setTimeout(loop, s && s.worker.current_run ? 700 : 2000); };
    loop();
    const onHash = () => setRoute(location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', onHash);
    return () => { on = false; clearTimeout(h); window.removeEventListener('hashchange', onHash); };
  }, []);
  const go = (r) => { location.hash = r; window.scrollTo({ top: 0, behavior: 'smooth' }); };
  if (!S) return html`<div className="shell"><aside className="side"><img className="logo" src="/static/brand/logo-white-on-dark.png" alt="SquadStack.ai" /></aside>
    <main><div className="skel" style=${{ height: 180, marginBottom: 16 }}></div><div className="grid g4">${[0, 1, 2, 3].map(i => html`<div key=${i} className="skel" style=${{ height: 110 }}></div>`)}</div></main></div>`;
  const [page, arg] = route.split('/');
  let body;
  if (page === 'run' && arg) body = html`<${RunDetail} key=${arg} id=${arg} S=${S} go=${go} />`;
  else if (page === 'run') body = html`<${RunTest} S=${S} go=${go} />`;
  else if (page === 'scenarios') body = html`<${Scenarios} S=${S} reload=${reload} />`;
  else if (page === 'suites') body = html`<${Suites} S=${S} reload=${reload} go=${go} />`;
  else if (page === 'agents') body = html`<${Agents} S=${S} reload=${reload} />`;
  else if (page === 'history') body = html`<${History} S=${S} go=${go} />`;
  else if (page === 'settings') body = html`<${Settings} S=${S} reload=${reload} />`;
  else body = html`<${Overview} S=${S} go=${go} />`;
  return html`<${ToastCtx.Provider} value=${toast}><${ImportCtx.Provider} value=${() => setImportOpen(true)}><div className="shell"><${Sidebar} S=${S} route=${route} go=${go} />
    <main key=${page + (arg || '')}>${body}</main></div>
    ${importOpen && html`<${ImportLogin} S=${S} reload=${reload} onClose=${() => setImportOpen(false)} />`}
    <${Toasts} items=${toasts} /></${ImportCtx.Provider}></${ToastCtx.Provider}>`;
}

ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);
