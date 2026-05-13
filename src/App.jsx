import { useState, useEffect, useCallback, useRef } from "react";

const POLL_MS  = 5000;
const HIST_LEN = 40;

// ── Rolling history per server ────────────────────────────────────────────────
function useServerHistories() {
  const ref = useRef({});
  const push = useCallback((serverName, metrics) => {
    if (!ref.current[serverName]) {
      ref.current[serverName] = { cpu: [], mem: [], rx: [], io: [] };
    }
    const h = ref.current[serverName];
    const push1 = (arr, v) => { arr.push(v ?? 0); if (arr.length > HIST_LEN) arr.shift(); };
    push1(h.cpu, metrics?.cpu?.percent);
    push1(h.mem, metrics?.memory?.percent);
    push1(h.rx,  metrics?.network?.rxKbps);
    push1(h.io,  metrics?.disk?.readMBps);
    return { ...ref.current };
  }, []);
  return [ref.current, push];
}

// ── Primitives ────────────────────────────────────────────────────────────────
const clr = {
  pct:  v => v > 85 ? "#ff4757" : v > 65 ? "#ffa502" : "#2ed573",
  disk: v => v > 85 ? "#ff4757" : v > 70 ? "#ffa502" : "#a29bfe",
  load: v => v > 4  ? "#ff4757" : v > 2  ? "#ffa502" : "#2ed573",
  temp: v => v > 75 ? "#ff4757" : v > 60 ? "#ffa502" : "#2ed573",
  hang: v => v >= 80 ? "#ff4757" : v >= 50 ? "#ffa502" : v >= 25 ? "#ffd32a" : "#2ed573",
  sev:  s => s === "CRITICAL" ? "#ff4757" : s === "WARNING" ? "#ffa502" : "#74b9ff",
  pri:  p => p === "IMMEDIATE" ? "#ff4757" : p === "SHORT_TERM" ? "#ffa502" : "#2ed573",
  health: { CRITICAL:"#ff4757", WARNING:"#ffa502", DEGRADED:"#ffd32a", HEALTHY:"#2ed573", OPTIMAL:"#00d2ff" },
  hangLvl:{ CRITICAL:"#ff4757", HIGH:"#ff6b35", MEDIUM:"#ffa502", LOW:"#ffd32a", SAFE:"#2ed573" },
};

const Badge = ({ label, color, size = 10 }) => (
  <span style={{ background:`${color}22`, color, border:`1px solid ${color}44`, borderRadius:3,
    padding:"1px 6px", fontSize:size, fontFamily:"monospace", letterSpacing:1, textTransform:"uppercase",
    whiteSpace:"nowrap" }}>{label}</span>
);

const Card = ({ label, color = "#4a9eff", children, style = {} }) => (
  <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6,
    padding:"12px 14px", ...style }}>
    {label && <div style={{ fontSize:9, color, letterSpacing:2, fontWeight:700, marginBottom:6 }}>{label}</div>}
    {children}
  </div>
);

const Stat = ({ label, value, color = "#c8d6e5", small = false }) => (
  <div>
    <div style={{ fontSize:9, color:"#4a6080", letterSpacing:1 }}>{label}</div>
    <div style={{ fontSize:small?11:13, color, fontWeight:700, marginTop:2 }}>{value}</div>
  </div>
);

const Bar = ({ value, color, h = 4 }) => (
  <div style={{ height:h, background:"#1a2535", borderRadius:2, overflow:"hidden", marginTop:5 }}>
    <div style={{ height:"100%", width:`${Math.min(value||0,100)}%`, background:color,
      borderRadius:2, transition:"width 0.6s ease", boxShadow:`0 0 5px ${color}88` }} />
  </div>
);

function Sparkline({ data, color, height = 40 }) {
  if (!data || data.length < 2) return null;
  const w = 200, h = height;
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    return `${x},${y}`;
  });
  const [lx, ly] = pts[pts.length - 1].split(",");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width:"100%", height }}>
      <path d={`M0,${h} L${pts.join(" ")} L${w},${h} Z`} fill={color} opacity="0.12" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="2.5" fill={color}
        style={{ filter:`drop-shadow(0 0 4px ${color})` }} />
    </svg>
  );
}

function Gauge({ value, color, size = 80 }) {
  const r = 28, cx = size/2, cy = size/2, circ = Math.PI*r;
  const dash = (value/100)*circ;
  return (
    <svg width={size} height={size/2+10} viewBox={`0 0 ${size} ${size/2+10}`}>
      <path d={`M${cx-r},${cy} A${r},${r} 0 0,1 ${cx+r},${cy}`} fill="none" stroke="#1e2d3d" strokeWidth="5" strokeLinecap="round"/>
      <path d={`M${cx-r},${cy} A${r},${r} 0 0,1 ${cx+r},${cy}`} fill="none" stroke={color} strokeWidth="5"
        strokeLinecap="round" strokeDasharray={`${dash} ${circ}`}
        style={{ filter:`drop-shadow(0 0 4px ${color})`, transition:"stroke-dasharray 0.6s ease" }}/>
      <text x={cx} y={cy+4} textAnchor="middle" fill={color} fontSize="10"
        fontFamily="'JetBrains Mono',monospace" fontWeight="700">{Math.round(value)}%</text>
    </svg>
  );
}

// ── Hang Risk Gauge (radial full circle) ──────────────────────────────────────
function HangGauge({ score }) {
  const r = 38, cx = 52, cy = 52, circ = 2*Math.PI*r;
  const dash = (score/100)*circ;
  const color = clr.hang(score);
  return (
    <svg width="104" height="104" viewBox="0 0 104 104">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1a2535" strokeWidth="8" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth="8"
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
        style={{ filter:`drop-shadow(0 0 6px ${color})`, transition:"stroke-dasharray 0.8s ease" }} />
      <text x={cx} y={cy-6} textAnchor="middle" fill={color} fontSize="20"
        fontFamily="'JetBrains Mono',monospace" fontWeight="900">{score}</text>
      <text x={cx} y={cy+10} textAnchor="middle" fill="#4a6080" fontSize="8"
        fontFamily="'JetBrains Mono',monospace">HANG RISK</text>
    </svg>
  );
}

// ── Server status dot ─────────────────────────────────────────────────────────
function StatusDot({ status, animate = true }) {
  const color = status === "live" ? "#2ed573" : status === "error" ? "#ff4757" : "#ffa502";
  return (
    <div style={{ width:8, height:8, borderRadius:"50%", background:color,
      boxShadow:`0 0 6px ${color}`, flexShrink:0,
      animation: animate ? "pulse 2s infinite" : "none" }} />
  );
}

// ── Server health quick summary ───────────────────────────────────────────────
function serverQuickHealth(metrics) {
  if (!metrics) return { score: 0, color: "#4a6080", label: "OFFLINE" };
  const cpu  = metrics.cpu?.percent || 0;
  const mem  = metrics.memory?.percent || 0;
  const disk = metrics.disk?.usedPercent || 0;
  const load = metrics.cpu?.loadAvg?.[0] || 0;
  const cores= metrics.cpu?.cores || 1;
  const loadRatio = load / cores;

  let score = 100;
  if (cpu > 90) score -= 30; else if (cpu > 75) score -= 15;
  if (mem > 90) score -= 30; else if (mem > 75) score -= 15;
  if (disk > 90) score -= 20; else if (disk > 75) score -= 10;
  if (loadRatio > 2) score -= 20; else if (loadRatio > 1) score -= 10;
  score = Math.max(0, score);

  const label = score >= 85 ? "HEALTHY" : score >= 60 ? "WARNING" : score >= 30 ? "DEGRADED" : "CRITICAL";
  const color = clr.health[label] || "#4a6080";
  return { score, color, label };
}

// ── Quick hang risk score (client-side, before AI) ────────────────────────────
function quickHangRisk(metrics) {
  if (!metrics) return 0;
  const cpu  = metrics.cpu?.percent || 0;
  const mem  = metrics.memory?.percent || 0;
  const swap = metrics.memory?.swapPercent || 0;
  const disk = metrics.disk?.usedPercent || 0;
  const load = metrics.cpu?.loadAvg?.[0] || 0;
  const cores= metrics.cpu?.cores || 1;
  const blocked = metrics.processes?.blocked || 0;

  let risk = 0;
  if (load / cores > 3)  risk += 30;
  else if (load / cores > 2) risk += 20;
  else if (load / cores > 1.5) risk += 10;
  if (mem + swap > 180)  risk += 30;
  else if (mem > 90)     risk += 20;
  else if (mem > 80)     risk += 10;
  if (disk > 95)         risk += 20;
  else if (disk > 85)    risk += 10;
  if (cpu > 95)          risk += 15;
  else if (cpu > 85)     risk += 8;
  if (blocked > 10)      risk += 15;
  else if (blocked > 5)  risk += 8;
  return Math.min(100, risk);
}

// ══════════════════════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [fleet,      setFleet]      = useState([]);         // [{name,status,data,error}]
  const [fetchErr,   setFetchErr]   = useState(null);
  const [selected,   setSelected]   = useState(null);       // server name
  const [tab,        setTab]        = useState("overview");
  const [aiResult,   setAiResult]   = useState({});         // {serverName: result}
  const [aiLoading,  setAiLoading]  = useState(null);       // server name currently analyzing
  const [aiError,    setAiError]    = useState({});
  const [histories,  pushHistory]   = useServerHistories();
  const [_, forceUpdate]            = useState(0);

  // ── Poll all servers ───────────────────────────────────────────────────────
  const pollAll = useCallback(async () => {
    try {
      const res = await fetch("/api/all-metrics", { signal: AbortSignal.timeout(12000) });
      const json = await res.json();
      if (json.error) { setFetchErr(json.error); return; }
      setFetchErr(null);
      setFleet(json.servers || []);
      // Push histories
      for (const srv of json.servers || []) {
        if (srv.status === "live" && srv.data) {
          pushHistory(srv.name, srv.data);
        }
      }
      forceUpdate(n => n + 1);
      // Auto-select first live server
      setSelected(prev => {
        if (prev) return prev;
        const first = (json.servers || []).find(s => s.status === "live");
        return first ? first.name : null;
      });
    } catch (e) {
      setFetchErr(e.message);
    }
  }, [pushHistory]);

  useEffect(() => {
    pollAll();
    const id = setInterval(pollAll, POLL_MS);
    return () => clearInterval(id);
  }, [pollAll]);

  // ── AI Analysis ───────────────────────────────────────────────────────────
  const runAi = useCallback(async (serverName) => {
    const srv = fleet.find(s => s.name === serverName);
    if (!srv || srv.status !== "live") return;
    const m = srv.data;
    setAiLoading(serverName);
    setAiError(p => ({ ...p, [serverName]: null }));
    setAiResult(p => ({ ...p, [serverName]: null }));
    setTab("ai");

    const hist = histories[serverName] || {};
    const snapshot = {
      hostname:         m.hostname,
      distro:           m.distro,
      kernel:           m.kernel,
      uptime:           m.uptime,
      cpu_model:        m.cpu?.model,
      cpu_cores:        m.cpu?.cores,
      cpu_percent:      m.cpu?.percent,
      cpu_per_core:     m.cpu?.perCore,
      cpu_load_avg_1m:  m.cpu?.loadAvg?.[0],
      cpu_load_avg_5m:  m.cpu?.loadAvg?.[1],
      cpu_load_avg_15m: m.cpu?.loadAvg?.[2],
      cpu_temp_c:       m.cpu?.temp,
      load_vs_cores:    m.cpu?.loadAvg?.[0] && m.cpu?.cores
        ? parseFloat((m.cpu.loadAvg[0] / m.cpu.cores).toFixed(2)) : null,
      memory_percent:   m.memory?.percent,
      memory_used_gb:   m.memory?.usedGB,
      memory_total_gb:  m.memory?.totalGB,
      swap_percent:     m.memory?.swapPercent,
      swap_used_gb:     m.memory?.swapUsedGB,
      combined_mem_swap_pct: m.memory?.percent && m.memory?.swapPercent
        ? Math.round((m.memory.percent + m.memory.swapPercent) / 2) : null,
      disk_used_pct:    m.disk?.usedPercent,
      disk_total_gb:    m.disk?.totalGB,
      disk_used_gb:     m.disk?.usedGB,
      disk_read_mbps:   m.disk?.readMBps,
      disk_write_mbps:  m.disk?.writeMBps,
      network_rx_kbps:  m.network?.rxKbps,
      network_tx_kbps:  m.network?.txKbps,
      processes_total:  m.processes?.total,
      processes_running:m.processes?.running,
      processes_blocked:m.processes?.blocked,
      top_processes_by_cpu: (m.processes?.list || []).slice(0, 8).map(p => ({
        name: p.name, pid: p.pid, cpu: p.cpu, mem_mb: p.memMB, state: p.state,
      })),
      cpu_trend_40s:    (hist.cpu || []).map(v => Math.round(v)),
      mem_trend_40s:    (hist.mem || []).map(v => Math.round(v)),
      io_trend_40s:     (hist.io  || []).map(v => Math.round(v)),
      quick_hang_risk:  quickHangRisk(m),
    };

    try {
      const res = await fetch("/api/ai-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot, serverName }),
        signal: AbortSignal.timeout(60000),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setAiResult(p => ({ ...p, [serverName]: data }));
    } catch (e) {
      setAiError(p => ({ ...p, [serverName]: e.message }));
    } finally {
      setAiLoading(null);
    }
  }, [fleet, histories]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const selectedSrv  = fleet.find(s => s.name === selected);
  const metrics      = selectedSrv?.status === "live" ? selectedSrv.data : null;
  const srvHist      = histories[selected] || {};
  const aiRes        = aiResult[selected];
  const aiErr        = aiError[selected];
  const analyzing    = aiLoading === selected;

  // Critical servers needing attention
  const criticalServers = fleet.filter(s => {
    if (s.status !== "live") return true;
    const r = quickHangRisk(s.data);
    return r >= 50;
  });

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ height:"100vh", display:"flex", flexDirection:"column",
      background:"#080d14", color:"#c8d6e5",
      fontFamily:"'JetBrains Mono','Fira Code',monospace", overflow:"hidden" }}>

      {/* scanlines */}
      <div style={{ position:"fixed", inset:0, pointerEvents:"none", zIndex:100,
        background:"repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,0.02) 2px,rgba(0,0,0,0.02) 4px)" }} />

      {/* ── Top Header ── */}
      <div style={{ borderBottom:"1px solid #1e2d3d", background:"#070c18",
        padding:"8px 16px", display:"flex", alignItems:"center",
        justifyContent:"space-between", flexShrink:0, zIndex:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:12 }}>
          <span style={{ fontSize:13, fontWeight:900, color:"#4a9eff", letterSpacing:3 }}>SYSWATCH</span>
          <span style={{ fontSize:10, color:"#2a3a50", letterSpacing:2 }}>FLEET MONITOR</span>
          <Badge label={`${fleet.length} SERVERS`} color="#4a9eff" />
          <Badge label={`${fleet.filter(s=>s.status==="live").length} LIVE`} color="#2ed573" />
          {fleet.filter(s=>s.status==="error").length > 0 && (
            <Badge label={`${fleet.filter(s=>s.status==="error").length} OFFLINE`} color="#ff4757" />
          )}
        </div>
        <div style={{ display:"flex", gap:16, alignItems:"center" }}>
          {/* Global critical warnings */}
          {criticalServers.length > 0 && (
            <div style={{ display:"flex", alignItems:"center", gap:6,
              background:"#ff475715", border:"1px solid #ff475744",
              borderRadius:4, padding:"3px 10px" }}>
              <div style={{ width:6, height:6, borderRadius:"50%", background:"#ff4757",
                animation:"pulse 1s infinite" }} />
              <span style={{ fontSize:10, color:"#ff4757" }}>
                {criticalServers.length} SERVER{criticalServers.length>1?"S":""} NEED ATTENTION
              </span>
            </div>
          )}
          <span style={{ fontSize:10, color:"#2a3a50" }}>
            ↻ every {POLL_MS/1000}s
          </span>
        </div>
      </div>

      {fetchErr && (
        <div style={{ background:"#1a0d0d", borderBottom:"1px solid #ff475744",
          padding:"6px 16px", display:"flex", gap:10, alignItems:"center", flexShrink:0 }}>
          <span style={{ color:"#ff4757", fontSize:11 }}>⚠ {fetchErr}</span>
          <span style={{ color:"#4a6080", fontSize:10 }}>Check SERVERS env var in Netlify settings</span>
        </div>
      )}

      {/* ── Body: sidebar + main ── */}
      <div style={{ display:"flex", flex:1, overflow:"hidden" }}>

        {/* ── LEFT SIDEBAR — server list ── */}
        <div style={{ width:220, borderRight:"1px solid #1e2d3d", background:"#070c18",
          overflowY:"auto", flexShrink:0 }}>
          <div style={{ padding:"10px 12px 4px", fontSize:9, color:"#2a3a50", letterSpacing:2, fontWeight:700 }}>
            SERVERS
          </div>

          {fleet.length === 0 && (
            <div style={{ padding:"16px 12px", fontSize:10, color:"#2a3a50" }}>
              No servers configured.<br/>Add SERVERS to Netlify env vars.
            </div>
          )}

          {fleet.map(srv => {
            const qh   = serverQuickHealth(srv.data);
            const risk = quickHangRisk(srv.data);
            const isSelected = selected === srv.name;
            return (
              <div key={srv.name} onClick={() => setSelected(srv.name)}
                style={{ padding:"10px 12px", cursor:"pointer", transition:"background 0.15s",
                  background: isSelected ? "#0d1828" : "transparent",
                  borderLeft: isSelected ? "2px solid #4a9eff" : "2px solid transparent",
                  borderBottom:"1px solid #0d1620" }}>
                <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:5 }}>
                  <StatusDot status={srv.status} />
                  <span style={{ fontSize:12, fontWeight:700, color: isSelected ? "#e8f0f8" : "#8899aa",
                    flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                    {srv.name}
                  </span>
                  {srv.status === "live" && (
                    <Badge label={qh.label} color={qh.color} size={8} />
                  )}
                </div>
                {srv.status === "live" && srv.data && (
                  <>
                    <div style={{ display:"flex", gap:8, marginBottom:4 }}>
                      <span style={{ fontSize:9, color:clr.pct(srv.data.cpu?.percent||0) }}>
                        CPU {Math.round(srv.data.cpu?.percent||0)}%
                      </span>
                      <span style={{ fontSize:9, color:clr.pct(srv.data.memory?.percent||0) }}>
                        MEM {Math.round(srv.data.memory?.percent||0)}%
                      </span>
                      <span style={{ fontSize:9, color:clr.disk(srv.data.disk?.usedPercent||0) }}>
                        DSK {Math.round(srv.data.disk?.usedPercent||0)}%
                      </span>
                    </div>
                    {/* Mini hang risk bar */}
                    <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <span style={{ fontSize:8, color:"#4a6080", letterSpacing:1, whiteSpace:"nowrap" }}>HANG</span>
                      <div style={{ flex:1, height:3, background:"#1a2535", borderRadius:2, overflow:"hidden" }}>
                        <div style={{ height:"100%", width:`${risk}%`, background:clr.hang(risk),
                          borderRadius:2, transition:"width 0.6s ease" }} />
                      </div>
                      <span style={{ fontSize:8, color:clr.hang(risk), minWidth:20 }}>{risk}%</span>
                    </div>
                  </>
                )}
                {srv.status === "error" && (
                  <div style={{ fontSize:9, color:"#ff4757", marginTop:2 }}>
                    OFFLINE — {srv.error?.slice(0,30)}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ── MAIN PANEL ── */}
        <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>

          {/* Server header bar */}
          {selectedSrv && (
            <div style={{ borderBottom:"1px solid #1e2d3d", background:"#0a1220",
              padding:"8px 16px", display:"flex", alignItems:"center",
              justifyContent:"space-between", flexShrink:0 }}>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <StatusDot status={selectedSrv.status} />
                <span style={{ fontSize:13, fontWeight:700, color:"#e8f0f8" }}>{selectedSrv.name}</span>
                {metrics && <>
                  <span style={{ fontSize:10, color:"#4a6080" }}>
                    {metrics.hostname} · {metrics.distro} · {metrics.kernel}
                  </span>
                  <Badge label={`UP ${metrics.uptime}`} color="#3a5a7a" />
                  <span style={{ fontSize:10, color:clr.load(metrics.cpu?.loadAvg?.[0]) }}>
                    LOAD {metrics.cpu?.loadAvg?.[0]?.toFixed(2)}
                  </span>
                  {metrics.cpu?.temp != null && (
                    <span style={{ fontSize:10, color:clr.temp(metrics.cpu.temp) }}>
                      {Math.round(metrics.cpu.temp)}°C
                    </span>
                  )}
                </>}
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                {/* Quick hang risk pill */}
                {metrics && (() => {
                  const r = quickHangRisk(metrics);
                  return (
                    <div style={{ background:`${clr.hang(r)}15`, border:`1px solid ${clr.hang(r)}44`,
                      borderRadius:4, padding:"3px 10px", display:"flex", alignItems:"center", gap:6 }}>
                      <span style={{ fontSize:9, color:"#4a6080", letterSpacing:1 }}>HANG RISK</span>
                      <span style={{ fontSize:12, color:clr.hang(r), fontWeight:900 }}>{r}%</span>
                    </div>
                  );
                })()}
                <button onClick={() => runAi(selected)}
                  disabled={analyzing || selectedSrv.status !== "live"}
                  style={{ background: (analyzing||selectedSrv.status!=="live") ? "#1a2535"
                    : "linear-gradient(135deg,#1a4a7a,#0d3060)",
                    border:"1px solid #2a5a9a", borderRadius:4, padding:"5px 14px",
                    color:(analyzing||selectedSrv.status!=="live") ? "#4a6080" : "#7ecfff",
                    cursor:(analyzing||selectedSrv.status!=="live") ? "not-allowed" : "pointer",
                    fontSize:11, letterSpacing:1, fontFamily:"inherit", fontWeight:700,
                    boxShadow:(analyzing||selectedSrv.status!=="live") ? "none" : "0 0 10px rgba(74,158,255,0.2)" }}>
                  {analyzing ? "⟳ ANALYZING..." : "⚡ AI ANALYSIS"}
                </button>
              </div>
            </div>
          )}

          {/* Tabs */}
          {selectedSrv && (
            <div style={{ display:"flex", background:"#0a1220",
              borderBottom:"1px solid #1e2d3d", padding:"0 16px", flexShrink:0 }}>
              {[["overview","OVERVIEW"],["processes","PROCESSES"],["disk","DISK"],["ai","AI / PREDICTION"]].map(([id,label])=>(
                <button key={id} onClick={()=>setTab(id)} style={{
                  background:"none", border:"none", padding:"8px 14px",
                  color: tab===id ? "#4a9eff" : "#4a6080",
                  borderBottom: tab===id ? "2px solid #4a9eff" : "2px solid transparent",
                  cursor:"pointer", fontSize:10, letterSpacing:1.5,
                  fontFamily:"inherit", fontWeight:600 }}>
                  {label}
                  {id==="ai" && aiRes && (
                    <span style={{ marginLeft:6, fontSize:8,
                      color:clr.hangLvl[aiRes.hang_risk_level]||"#4a9eff" }}>
                      ●
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Tab content */}
          <div style={{ flex:1, overflowY:"auto", padding:"14px 16px" }}>

            {/* No server selected */}
            {!selectedSrv && (
              <div style={{ textAlign:"center", padding:"80px 20px", color:"#4a6080" }}>
                <div style={{ fontSize:28, marginBottom:12 }}>🖥</div>
                <div style={{ fontSize:13 }}>Select a server from the sidebar</div>
                <div style={{ fontSize:11, marginTop:6, color:"#2a3a50" }}>
                  Add servers via SERVERS env var in Netlify
                </div>
              </div>
            )}

            {/* Offline */}
            {selectedSrv?.status === "error" && (
              <div style={{ textAlign:"center", padding:"60px 20px" }}>
                <div style={{ fontSize:28, marginBottom:12 }}>⚠</div>
                <div style={{ fontSize:13, color:"#ff4757" }}>{selectedSrv.name} is OFFLINE</div>
                <div style={{ fontSize:11, color:"#8899aa", marginTop:8 }}>{selectedSrv.error}</div>
                <div style={{ fontSize:11, color:"#4a6080", marginTop:4 }}>
                  Check that the agent is running: <code style={{ color:"#2ed573" }}>systemctl status syswatch</code>
                </div>
              </div>
            )}

            {/* ════ OVERVIEW ══════════════════════════════════════════════ */}
            {metrics && tab === "overview" && (() => {
              const cpu=metrics.cpu, mem=metrics.memory, disk=metrics.disk, net=metrics.network;
              const cpuC=clr.pct(cpu.percent), memC=clr.pct(mem.percent), diskC=clr.disk(disk.usedPercent);
              const risk=quickHangRisk(metrics);
              return (
                <div>
                  {/* Hang risk banner if elevated */}
                  {risk >= 25 && (
                    <div style={{ background:`${clr.hang(risk)}12`, border:`1px solid ${clr.hang(risk)}44`,
                      borderRadius:6, padding:"10px 14px", marginBottom:12,
                      display:"flex", alignItems:"center", gap:12 }}>
                      <div style={{ width:8, height:8, borderRadius:"50%", background:clr.hang(risk),
                        boxShadow:`0 0 8px ${clr.hang(risk)}`, animation:"pulse 1s infinite" }} />
                      <span style={{ fontSize:11, color:clr.hang(risk), fontWeight:700 }}>
                        HANG RISK {risk}%
                      </span>
                      <span style={{ fontSize:11, color:"#8899aa" }}>
                        {risk>=80?"Server may become unresponsive SOON — run AI Analysis immediately":
                         risk>=50?"Elevated risk — monitor closely and consider running AI Analysis":
                         "Low-to-medium risk — keep monitoring"}
                      </span>
                      {risk >= 50 && (
                        <button onClick={()=>runAi(selected)} disabled={analyzing}
                          style={{ marginLeft:"auto", background:"#1a4a7a", border:"1px solid #2a5a9a",
                            borderRadius:4, padding:"4px 12px", color:"#7ecfff",
                            cursor:"pointer", fontSize:10, fontFamily:"inherit" }}>
                          ⚡ Analyze Now
                        </button>
                      )}
                    </div>
                  )}

                  {/* Gauges */}
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:12 }}>
                    {[
                      { label:"CPU",    value:cpu.percent,      color:cpuC,      sub:`${cpu.cores} cores · Load ${(cpu.loadAvg?.[0]||0).toFixed(2)}` },
                      { label:"MEMORY", value:mem.percent,      color:memC,      sub:`${mem.usedGB} / ${mem.totalGB} GB` },
                      { label:"DISK",   value:disk.usedPercent, color:diskC,     sub:`${disk.usedGB} / ${disk.totalGB} GB` },
                      { label:"SWAP",   value:mem.swapPercent,  color:"#a29bfe", sub:`${mem.swapUsedGB} / ${mem.swapTotalGB} GB` },
                    ].map(({ label, value, color, sub }) => (
                      <Card key={label} label={label} color={color}>
                        <div style={{ display:"flex", flexDirection:"column", alignItems:"center" }}>
                          <Gauge value={value} color={color} />
                          <span style={{ fontSize:9, color:"#4a6080", marginTop:2, textAlign:"center" }}>{sub}</span>
                        </div>
                      </Card>
                    ))}
                  </div>

                  {/* CPU cores */}
                  {cpu.perCore?.length > 0 && (
                    <Card label="CPU CORES" color={cpuC} style={{ marginBottom:12 }}>
                      <div style={{ display:"grid",
                        gridTemplateColumns:`repeat(${Math.min(cpu.perCore.length,16)},1fr)`,
                        gap:5, marginTop:6 }}>
                        {cpu.perCore.map((v, i) => {
                          const c=clr.pct(v);
                          return (
                            <div key={i} style={{ textAlign:"center" }}>
                              <div style={{ fontSize:8, color:"#4a6080", marginBottom:2 }}>C{i}</div>
                              <div style={{ height:48, background:"#0d1620", borderRadius:3,
                                overflow:"hidden", position:"relative", border:"1px solid #1e2d3d" }}>
                                <div style={{ position:"absolute", bottom:0, width:"100%",
                                  height:`${v}%`, background:`linear-gradient(to top,${c},${c}88)`,
                                  transition:"height 0.6s ease" }} />
                              </div>
                              <div style={{ fontSize:8, color:c, marginTop:2 }}>{Math.round(v)}%</div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  )}

                  {/* History sparklines */}
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr 1fr", gap:10, marginBottom:12 }}>
                    {[
                      { label:"CPU HISTORY",  data:srvHist.cpu, color:cpuC,      unit:"%" },
                      { label:"MEM HISTORY",  data:srvHist.mem, color:memC,      unit:"%" },
                      { label:"NET RX",       data:srvHist.rx,  color:"#00d2ff", unit:" kbps" },
                      { label:"DISK READ",    data:srvHist.io,  color:"#a29bfe", unit:" MB/s" },
                    ].map(({ label, data, color, unit }) => (
                      <Card key={label} label={label} color={color}>
                        {data && data.length > 1
                          ? <><Sparkline data={data} color={color} height={42} />
                              <div style={{ fontSize:9, color:"#4a6080", textAlign:"right", marginTop:2 }}>
                                now: {Math.round(data[data.length-1])}{unit}
                              </div></>
                          : <div style={{ height:42, display:"flex", alignItems:"center",
                              justifyContent:"center", color:"#2a3a50", fontSize:10 }}>collecting…</div>
                        }
                      </Card>
                    ))}
                  </div>

                  {/* Disk + Net */}
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
                    <Card label="DISK I/O" color={diskC}>
                      <div style={{ display:"flex", gap:16, marginTop:6 }}>
                        <Stat label="USED"  value={`${disk.usedPercent}%`}    color={diskC} />
                        <Stat label="READ"  value={`${disk.readMBps} MB/s`}   color="#a29bfe" />
                        <Stat label="WRITE" value={`${disk.writeMBps} MB/s`}  color="#fd79a8" />
                        <Stat label="FREE"  value={`${parseFloat((disk.totalGB-disk.usedGB).toFixed(1))} GB`} color="#4a6080" />
                      </div>
                      <Bar value={disk.usedPercent} color={diskC} />
                    </Card>
                    <Card label="NETWORK" color="#00d2ff">
                      <div style={{ display:"flex", gap:16, marginTop:6 }}>
                        <Stat label="IFACE" value={net.iface}               color="#4a6080" />
                        <Stat label="RX"    value={`${net.rxKbps} kbps`}   color="#00d2ff" />
                        <Stat label="TX"    value={`${net.txKbps} kbps`}   color="#74b9ff" />
                        <Stat label="TOTAL" value={`${net.rxTotal} GB`}     color="#4a6080" />
                      </div>
                      <Bar value={Math.min(net.rxKbps/50,100)} color="#00d2ff" />
                    </Card>
                  </div>
                </div>
              );
            })()}

            {/* ════ PROCESSES ═════════════════════════════════════════════ */}
            {metrics && tab === "processes" && (
              <Card label={`PROCESSES — ${metrics.processes?.total} total · ${metrics.processes?.running} running · ${metrics.processes?.blocked} blocked`} color="#a29bfe">
                <div style={{ overflowX:"auto", marginTop:8 }}>
                  <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
                    <thead>
                      <tr style={{ borderBottom:"1px solid #1e2d3d" }}>
                        {["NAME","PID","USER","CPU%","MEM MB","STATE"].map(h=>(
                          <th key={h} style={{ textAlign:"left", padding:"5px 8px", color:"#4a6080",
                            fontWeight:600, letterSpacing:1, fontSize:9 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...(metrics.processes?.list||[])].sort((a,b)=>b.cpu-a.cpu).map(p=>(
                        <tr key={p.pid} style={{ borderBottom:"1px solid #0d1620", transition:"background 0.2s" }}
                          onMouseEnter={e=>e.currentTarget.style.background="#0d1a2a"}
                          onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                          <td style={{ padding:"6px 8px", color:"#e8f0f8", fontWeight:600 }}>{p.name}</td>
                          <td style={{ padding:"6px 8px", color:"#4a6080" }}>{p.pid}</td>
                          <td style={{ padding:"6px 8px", color:"#7ecfff" }}>{p.user}</td>
                          <td style={{ padding:"6px 8px" }}><span style={{ color:clr.pct(p.cpu*4) }}>{p.cpu}%</span></td>
                          <td style={{ padding:"6px 8px", color:"#a29bfe" }}>{p.memMB}</td>
                          <td style={{ padding:"6px 8px" }}>
                            <Badge label={p.state} size={9}
                              color={p.state==="Z"?"#ff4757":p.state==="R"?"#ffa502":"#2ed573"} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* ════ DISK ══════════════════════════════════════════════════ */}
            {metrics && tab === "disk" && (() => {
              const disk=metrics.disk, diskC=clr.disk(disk.usedPercent);
              const free=parseFloat((disk.totalGB-disk.usedGB).toFixed(1));
              return (
                <div>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:12 }}>
                    <Card label="FILESYSTEM" color={diskC}>
                      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12, marginTop:8 }}>
                        <Stat label="MOUNT"  value={disk.mount||"/"}        color="#e8f0f8" />
                        <Stat label="TOTAL"  value={`${disk.totalGB} GB`}   color="#c8d6e5" />
                        <Stat label="USED"   value={`${disk.usedGB} GB`}    color={diskC} />
                        <Stat label="FREE"   value={`${free} GB`}           color="#2ed573" />
                        <Stat label="READ"   value={`${disk.readMBps} MB/s`} color="#a29bfe" />
                        <Stat label="WRITE"  value={`${disk.writeMBps} MB/s`} color="#fd79a8" />
                      </div>
                      <Bar value={disk.usedPercent} color={diskC} h={6} />
                      <div style={{ fontSize:9, color:diskC, marginTop:4, textAlign:"right" }}>
                        {Math.round(disk.usedPercent)}% USED
                      </div>
                    </Card>

                    <Card label="DISK READ HISTORY" color="#a29bfe">
                      {srvHist.io && srvHist.io.length > 1
                        ? <><Sparkline data={srvHist.io} color="#a29bfe" height={80} />
                            <div style={{ display:"flex", justifyContent:"space-between", marginTop:4 }}>
                              <span style={{ fontSize:9, color:"#4a6080" }}>
                                avg: {Math.round((srvHist.io.reduce((a,b)=>a+b,0))/srvHist.io.length)} MB/s
                              </span>
                              <span style={{ fontSize:9, color:"#a29bfe" }}>
                                now: {Math.round(srvHist.io[srvHist.io.length-1])} MB/s
                              </span>
                            </div></>
                        : <div style={{ height:80, display:"flex", alignItems:"center",
                            justifyContent:"center", color:"#2a3a50", fontSize:10 }}>collecting data…</div>
                      }
                    </Card>
                  </div>

                  {/* Disk health tips */}
                  <Card label="DISK HEALTH INDICATORS" color="#ffa502">
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:10, marginTop:8 }}>
                      {[
                        { label:"USAGE STATUS", value: disk.usedPercent>=90?"CRITICAL":disk.usedPercent>=75?"WARNING":"HEALTHY",
                          color: disk.usedPercent>=90?"#ff4757":disk.usedPercent>=75?"#ffa502":"#2ed573" },
                        { label:"WRITE LOAD",   value: disk.writeMBps>100?"HIGH":disk.writeMBps>50?"MEDIUM":"LOW",
                          color: disk.writeMBps>100?"#ff4757":disk.writeMBps>50?"#ffa502":"#2ed573" },
                        { label:"READ LOAD",    value: disk.readMBps>200?"HIGH":disk.readMBps>100?"MEDIUM":"LOW",
                          color: disk.readMBps>200?"#ff4757":disk.readMBps>100?"#ffa502":"#2ed573" },
                      ].map(({ label, value, color }) => (
                        <div key={label} style={{ background:"#0d1620", borderRadius:4, padding:"10px 12px",
                          textAlign:"center" }}>
                          <div style={{ fontSize:9, color:"#4a6080", marginBottom:6, letterSpacing:1 }}>{label}</div>
                          <Badge label={value} color={color} />
                        </div>
                      ))}
                    </div>
                    <div style={{ marginTop:10, fontSize:10, color:"#4a6080", lineHeight:1.6 }}>
                      {disk.usedPercent >= 90 && "⚠ CRITICAL: Disk above 90% — writes may hang. Run: du -sh /* | sort -hr | head -20"}
                      {disk.usedPercent >= 75 && disk.usedPercent < 90 && "⚡ WARNING: Disk above 75%. Plan cleanup: journalctl --vacuum-size=500M"}
                      {disk.usedPercent < 75 && "✓ Disk usage is within healthy range."}
                    </div>
                  </Card>
                </div>
              );
            })()}

            {/* ════ AI ANALYSIS + HANG PREDICTION ════════════════════════ */}
            {tab === "ai" && (
              <div>
                {!aiRes && !analyzing && !aiErr && (
                  <div style={{ textAlign:"center", padding:"50px 20px",
                    border:"1px dashed #1e2d3d", borderRadius:6, color:"#4a6080" }}>
                    <div style={{ fontSize:28, marginBottom:10 }}>⚡</div>
                    <div style={{ fontSize:13, marginBottom:6 }}>
                      {!metrics ? "Select a live server first" : `Click AI ANALYSIS to analyze ${selected}`}
                    </div>
                    <div style={{ fontSize:11 }}>
                      AI will assess hang risk, explain high utilization, and predict failure timeline
                    </div>
                  </div>
                )}

                {analyzing && (
                  <div style={{ textAlign:"center", padding:"50px 20px" }}>
                    <div style={{ fontSize:12, color:"#4a9eff", marginBottom:14 }}>
                      ⟳ Analyzing {selected}…
                    </div>
                    <div style={{ display:"flex", gap:6, justifyContent:"center", marginBottom:16 }}>
                      {[0,1,2,3,4].map(i=>(
                        <div key={i} style={{ width:8, height:8, borderRadius:"50%", background:"#4a9eff",
                          animation:`bounce 1.2s ${i*0.15}s infinite` }} />
                      ))}
                    </div>
                    <div style={{ fontSize:10, color:"#2a3a50" }}>
                      Assessing hang risk · Analyzing utilization · Predicting failure timeline…
                    </div>
                  </div>
                )}

                {aiErr && (
                  <div style={{ background:"#1a0d0d", border:"1px solid #ff4757",
                    borderRadius:6, padding:14, color:"#ff6b81", fontSize:12 }}>
                    ⚠ {aiErr}
                  </div>
                )}

                {aiRes && (() => {
                  const hangClr = clr.hangLvl[aiRes.hang_risk_level] || "#4a9eff";
                  const healthColor = clr.health[aiRes.overall_health] || "#4a9eff";
                  return (
                    <div style={{ display:"flex", flexDirection:"column", gap:10 }}>

                      {/* ── HANG PREDICTION BANNER ── */}
                      <div style={{ background:`${hangClr}10`, border:`2px solid ${hangClr}55`,
                        borderRadius:8, padding:"16px 20px",
                        display:"flex", alignItems:"center", gap:20 }}>
                        <HangGauge score={aiRes.hang_risk_score || 0} />
                        <div style={{ flex:1 }}>
                          <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:8 }}>
                            <Badge label={`HANG RISK: ${aiRes.hang_risk_level}`} color={hangClr} size={11} />
                            <Badge label={aiRes.overall_health} color={healthColor} size={11} />
                            <span style={{ fontSize:11, fontWeight:900, color:"#e8f0f8" }}>
                              Health Score: {aiRes.health_score}/100
                            </span>
                          </div>
                          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8 }}>
                            <span style={{ fontSize:10, color:"#4a6080", letterSpacing:1 }}>
                              TIME TO HANG:
                            </span>
                            <span style={{ fontSize:14, fontWeight:900, color:hangClr }}>
                              {aiRes.estimated_time_to_hang || "N/A"}
                            </span>
                          </div>
                          <p style={{ fontSize:12, color:"#c8d6e5", lineHeight:1.6, margin:0 }}>
                            {aiRes.summary}
                          </p>
                        </div>
                      </div>

                      {/* ── HANG INDICATORS ── */}
                      {aiRes.hang_indicators?.length > 0 && (
                        <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6, padding:"12px 14px" }}>
                          <div style={{ fontSize:9, color:"#ff4757", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                            🔴 HANG INDICATORS
                          </div>
                          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
                            {aiRes.hang_indicators.map((h, i) => (
                              <div key={i} style={{ background:"#0d1620",
                                borderLeft:`3px solid ${clr.sev(h.severity)}`,
                                padding:"8px 12px", borderRadius:"0 4px 4px 0" }}>
                                <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                                  <span style={{ fontSize:11, color:"#e8f0f8", fontWeight:600 }}>{h.signal}</span>
                                  <Badge label={h.severity} color={clr.sev(h.severity)} size={9} />
                                </div>
                                <div style={{ fontSize:10, color:"#ffa502" }}>
                                  {h.value} <span style={{ color:"#4a6080" }}>/ threshold: {h.threshold}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ── EARLY WARNINGS ── */}
                      {aiRes.early_warnings?.length > 0 && (
                        <div style={{ background:"#0a1220", border:"1px solid #ffa50244", borderRadius:6, padding:"12px 14px" }}>
                          <div style={{ fontSize:9, color:"#ffa502", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                            ⚡ EARLY WARNINGS — ACT NOW
                          </div>
                          {aiRes.early_warnings.map((w, i) => (
                            <div key={i} style={{ background:"#0d1218", borderLeft:"3px solid #ffa502",
                              padding:"8px 12px", borderRadius:"0 4px 4px 0", marginBottom:6 }}>
                              <div style={{ fontSize:11, color:"#ffa502", fontWeight:600, marginBottom:4 }}>{w.warning}</div>
                              <div style={{ fontSize:10, color:"#8899aa" }}>→ {w.action}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ── HIGH UTILIZATION REASONS ── */}
                      {aiRes.high_utilization_reasons?.length > 0 && (
                        <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6, padding:"12px 14px" }}>
                          <div style={{ fontSize:9, color:"#a29bfe", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                            WHY IS UTILIZATION HIGH?
                          </div>
                          {aiRes.high_utilization_reasons.map((r, i) => (
                            <div key={i} style={{ background:"#0d1620", borderLeft:"3px solid #a29bfe",
                              padding:"8px 12px", borderRadius:"0 4px 4px 0", marginBottom:6,
                              display:"flex", gap:12, alignItems:"flex-start" }}>
                              <Badge label={r.resource} color="#a29bfe" size={9} />
                              <div style={{ flex:1 }}>
                                <div style={{ fontSize:11, color:"#c8d6e5", marginBottom:2 }}>{r.reason}</div>
                                {r.culprit && (
                                  <div style={{ fontSize:10, color:"#ffa502" }}>
                                    Culprit: <code style={{ color:"#ffd32a" }}>{r.culprit}</code>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ── ROOT CAUSE ── */}
                      <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6, padding:"12px 14px" }}>
                        <div style={{ fontSize:9, color:"#a29bfe", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                          ROOT CAUSE ANALYSIS
                        </div>
                        <p style={{ fontSize:12, color:"#c8d6e5", lineHeight:1.7, margin:0 }}>
                          {aiRes.root_cause_analysis}
                        </p>
                      </div>

                      {/* ── RECOMMENDATIONS ── */}
                      {aiRes.recommendations?.length > 0 && (
                        <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6, padding:"12px 14px" }}>
                          <div style={{ fontSize:9, color:"#2ed573", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                            RECOMMENDATIONS
                          </div>
                          {aiRes.recommendations.map((r, i) => (
                            <div key={i} style={{ background:"#0d1620",
                              borderLeft:`3px solid ${clr.pri(r.priority)}`,
                              padding:"8px 12px", borderRadius:"0 4px 4px 0", marginBottom:6 }}>
                              <Badge label={r.priority} color={clr.pri(r.priority)} size={9} />
                              <code style={{ fontSize:11, color:"#2ed573", display:"block",
                                margin:"5px 0 4px", background:"#0a1220",
                                padding:"3px 8px", borderRadius:3 }}>{r.action}</code>
                              <p style={{ fontSize:10, color:"#8899aa", margin:0, lineHeight:1.5 }}>
                                {r.rationale}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ── PREDICTED RISK ── */}
                      <div style={{ background:"#0a1220", border:"1px solid #ff475733", borderRadius:6, padding:"12px 14px" }}>
                        <div style={{ fontSize:9, color:"#ff4757", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                          PREDICTED RISK — NEXT 30–60 MINUTES
                        </div>
                        <p style={{ fontSize:12, color:"#c8d6e5", lineHeight:1.7, margin:0 }}>
                          {aiRes.predicted_risk}
                        </p>
                      </div>

                      {/* ── POSITIVES ── */}
                      {aiRes.positive_observations?.length > 0 && (
                        <div style={{ background:"#0a1220", border:"1px solid #1e2d3d", borderRadius:6, padding:"12px 14px" }}>
                          <div style={{ fontSize:9, color:"#2ed573", letterSpacing:2, fontWeight:700, marginBottom:8 }}>
                            HEALTHY SIGNALS
                          </div>
                          <ul style={{ margin:0, paddingLeft:16 }}>
                            {aiRes.positive_observations.map((o, i) => (
                              <li key={i} style={{ fontSize:11, color:"#8899aa", marginBottom:4, lineHeight:1.5 }}>
                                {o}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    </div>
                  );
                })()}
              </div>
            )}

          </div>
        </div>
      </div>

      <style>{`
        @keyframes pulse  { 0%,100%{opacity:1} 50%{opacity:0.4} }
        @keyframes bounce { 0%,80%,100%{transform:scale(0);opacity:.3} 40%{transform:scale(1);opacity:1} }
      `}</style>
    </div>
  );
}
