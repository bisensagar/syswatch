/**
 * SysWatch Metrics Agent v2
 * Collects hang-relevant metrics: iowait, blocked procs, zombie count, swap pressure
 *
 * SETUP:
 *   npm install express systeminformation cors dotenv
 *   node metrics-agent.js
 *
 * .env:
 *   PORT=4000
 *   API_KEY=mysecretkey123
 *   ALLOWED_ORIGIN=https://your-site.netlify.app
 */

require("dotenv").config();
const express = require("express");
const cors    = require("cors");
const si      = require("systeminformation");
const os      = require("os");

const app    = express();
const PORT   = process.env.PORT   || 4000;
const API_KEY= process.env.API_KEY || "dev-key-change-me";

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || "*", methods: ["GET","POST"] }));
app.use(express.json());

function requireApiKey(req, res, next) {
  if (req.headers["x-api-key"] !== API_KEY)
    return res.status(401).json({ error: "Unauthorized" });
  next();
}

// ── Health ─────────────────────────────────────────────────────────────────────
app.get("/health", (req, res) => res.json({ status:"ok", timestamp:Date.now() }));

// ── Metrics ────────────────────────────────────────────────────────────────────
app.get("/metrics", requireApiKey, async (req, res) => {
  try {
    const [cpuLoad, cpuData, memData, diskIO, fsData, netStats, osData, tempData, processData] =
      await Promise.all([
        si.currentLoad(),
        si.cpu(),
        si.mem(),
        si.disksIO(),
        si.fsSize(),
        si.networkStats(),
        si.osInfo(),
        si.cpuTemperature(),
        si.processes(),
      ]);

    // CPU
    const cpuPercent = parseFloat((cpuLoad.currentLoad || 0).toFixed(1));
    const cpuCores   = (cpuLoad.cpus || []).map(c => parseFloat((c.load || 0).toFixed(1)));
    const loadAvg    = os.loadavg();

    // Memory
    const memTotalGB  = parseFloat((memData.total / 1e9).toFixed(1));
    const memUsedGB   = parseFloat(((memData.total - memData.available) / 1e9).toFixed(2));
    const memPercent  = parseFloat(((memUsedGB / memTotalGB) * 100).toFixed(1));
    const swapTotalGB = parseFloat((memData.swaptotal / 1e9).toFixed(1));
    const swapUsedGB  = parseFloat((memData.swapused  / 1e9).toFixed(2));
    const swapPercent = swapTotalGB > 0
      ? parseFloat(((swapUsedGB / swapTotalGB) * 100).toFixed(1)) : 0;

    // Disk
    const mainFs     = (fsData || []).find(f => f.mount === "/") || fsData?.[0] || {};
    const diskUsedPct= parseFloat((mainFs.use || 0).toFixed(1));
    const diskReadMB = parseFloat(((diskIO?.rIO_sec || 0) / 1e6).toFixed(2));
    const diskWriteMB= parseFloat(((diskIO?.wIO_sec || 0) / 1e6).toFixed(2));
    const diskTotalGB= parseFloat(((mainFs.size || 0) / 1e9).toFixed(1));
    const diskUsedGB = parseFloat(((mainFs.used || 0) / 1e9).toFixed(2));

    // Network
    const primaryNet = (netStats || []).find(n => !n.iface.startsWith("lo")) || netStats?.[0] || {};
    const rxKbps     = parseFloat(((primaryNet.rx_sec || 0) / 1024).toFixed(1));
    const txKbps     = parseFloat(((primaryNet.tx_sec || 0) / 1024).toFixed(1));

    // Uptime
    const uptimeSec  = os.uptime();
    const uptime     = `${Math.floor(uptimeSec/86400)}d ${Math.floor((uptimeSec%86400)/3600)}h ${Math.floor((uptimeSec%3600)/60)}m`;

    // Processes — key hang metrics
    const procs       = processData?.list || [];
    const zombieCount = procs.filter(p => p.state === "Z").length;
    const blockedCount= procs.filter(p => p.state === "D").length; // D = uninterruptible sleep (I/O wait)

    const topProcesses = [...procs]
      .sort((a, b) => b.cpu - a.cpu)
      .slice(0, 20)
      .map(p => ({
        pid:   p.pid,
        name:  p.name,
        user:  p.user,
        cpu:   parseFloat((p.cpu   || 0).toFixed(1)),
        mem:   parseFloat((p.mem   || 0).toFixed(1)),
        memMB: parseFloat(((p.mem_rss || 0) / 1024).toFixed(1)),
        state: p.state || "S",
      }));

    res.json({
      timestamp: Date.now(),
      hostname:  osData?.hostname  || os.hostname(),
      platform:  osData?.platform  || os.platform(),
      distro:    osData?.distro    || "",
      kernel:    osData?.kernel    || os.release(),
      arch:      osData?.arch      || os.arch(),
      uptime,

      cpu: {
        model:   cpuData?.brand || "Unknown",
        cores:   cpuData?.cores || os.cpus().length,
        percent: cpuPercent,
        perCore: cpuCores,
        loadAvg: loadAvg.map(v => parseFloat(v.toFixed(2))),
        temp:    tempData?.main || null,
      },

      memory: {
        totalGB:     memTotalGB,
        usedGB:      memUsedGB,
        percent:     memPercent,
        swapTotalGB: swapTotalGB,
        swapUsedGB:  swapUsedGB,
        swapPercent: swapPercent,
      },

      disk: {
        mount:      mainFs.mount || "/",
        totalGB:    diskTotalGB,
        usedGB:     diskUsedGB,
        usedPercent:diskUsedPct,
        readMBps:   diskReadMB,
        writeMBps:  diskWriteMB,
      },

      network: {
        iface:   primaryNet.iface || "eth0",
        rxKbps:  rxKbps,
        txKbps:  txKbps,
        rxTotal: parseFloat(((primaryNet.rx_bytes || 0) / 1e9).toFixed(2)),
        txTotal: parseFloat(((primaryNet.tx_bytes || 0) / 1e9).toFixed(2)),
      },

      processes: {
        total:        processData?.all     || 0,
        running:      processData?.running || 0,
        blocked:      blockedCount,    // D-state = stuck in I/O — key hang signal
        zombie:       zombieCount,     // Z-state = hang signal
        list:         topProcesses,
      },
    });

  } catch (err) {
    console.error("[metrics]", err.message);
    res.status(500).json({ error: "Failed to collect metrics", detail: err.message });
  }
});

// ── AI proxy (OpenRouter) ──────────────────────────────────────────────────────
app.post("/ai", requireApiKey, async (req, res) => {
  const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
  if (!OPENROUTER_API_KEY)
    return res.status(501).json({ error: "OPENROUTER_API_KEY not set" });

  const { snapshot } = req.body || {};
  if (!snapshot) return res.status(400).json({ error: "Missing snapshot" });

  const prompt = `You are an expert Linux SRE. Analyze these metrics and assess hang risk.

METRICS: ${JSON.stringify(snapshot, null, 2)}

Respond ONLY with valid JSON:
{
  "overall_health":"CRITICAL|WARNING|DEGRADED|HEALTHY|OPTIMAL",
  "health_score":<0-100>,
  "hang_risk_score":<0-100>,
  "hang_risk_level":"SAFE|LOW|MEDIUM|HIGH|CRITICAL",
  "estimated_time_to_hang":"<N/A|~2 hours|~20 minutes|IMMINENT>",
  "summary":"<2 sentence summary>",
  "hang_indicators":[{"signal":"<metric>","value":"<val>","threshold":"<threshold>","severity":"WARNING|CRITICAL"}],
  "high_utilization_reasons":[{"resource":"<CPU|Memory|Disk|Network>","reason":"<explanation>","culprit":"<process if known>"}],
  "anomalies":[{"severity":"CRITICAL|WARNING|INFO","metric":"<name>","value":"<val>","finding":"<explanation>"}],
  "root_cause_analysis":"<paragraph>",
  "early_warnings":[{"warning":"<message>","action":"<what to do now>"}],
  "recommendations":[{"priority":"IMMEDIATE|SHORT_TERM|LONG_TERM","action":"<Linux command>","rationale":"<why>"}],
  "predicted_risk":"<30-60 min prediction paragraph>",
  "positive_observations":["<healthy signal>"]
}`;

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:4000",
        "X-Title": "SysWatch",
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL || "openrouter/free",
        temperature: 0.1,
        messages: [
          { role: "system", content: "You are an expert Linux SRE. Respond with valid JSON only." },
          { role: "user",   content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(55000),
    });

    const data = await upstream.json();
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));

    const text   = data.choices?.[0]?.message?.content || "";
    const jsonStr= text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    res.json(JSON.parse(jsonStr));
  } catch (err) {
    console.error("[ai]", err.message);
    res.status(500).json({ error: "AI analysis failed", detail: err.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`✓ SysWatch agent running on port ${PORT}`);
  console.log(`  Health:  http://localhost:${PORT}/health`);
  console.log(`  Metrics: http://localhost:${PORT}/metrics  (X-API-Key required)`);
  console.log(`  API Key: ${API_KEY}`);
});
