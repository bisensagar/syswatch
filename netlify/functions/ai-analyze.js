// netlify/functions/ai-analyze.js
// Sends server snapshot to AI (OpenRouter) and returns:
//  - Hang risk score + prediction
//  - High utilization root cause
//  - Early warning signals
//  - Actionable recommendations
//
// Set in Netlify → Environment Variables:
//   OPENROUTER_API_KEY = sk-or-...
//   AI_MODEL = openrouter/free  (or any model ID)

export default async (req) => {
  if (req.method !== "POST") {
    return json({ error: "POST only" }, 405);
  }

  const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
  const AI_MODEL = process.env.AI_MODEL || "openrouter/free";

  if (!OPENROUTER_API_KEY) {
    return json({ error: "OPENROUTER_API_KEY not set in Netlify environment variables" }, 501);
  }

  let body;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }

  const { snapshot, serverName } = body;
  if (!snapshot) return json({ error: "Missing snapshot" }, 400);

  const prompt = `You are an expert Linux systems administrator and SRE (Site Reliability Engineer).
Analyze the following REAL server metrics from server "${serverName || "unknown"}" and provide:
1. A hang/freeze risk assessment — will this server become unresponsive soon?
2. Root cause analysis for any high resource utilization
3. Early warning signals that operators must act on NOW

Key hang indicators to watch for:
- Load average sustained above 2x CPU core count = process queue overload
- Memory + swap both above 90% = OOM killer imminent
- CPU iowait above 30% = disk bottleneck freezing processes
- Zombie process count growing = parent process failure cascade
- Disk usage above 95% = writes will hang (logs, databases)
- Blocked processes > 5 = resource contention (mutex/lock deadlock)
- Single process consuming > 80% CPU for sustained period = runaway process

REAL METRICS:
${JSON.stringify(snapshot, null, 2)}

Respond ONLY with this exact JSON (no markdown, no preamble, no explanation outside JSON):
{
  "overall_health": "CRITICAL|WARNING|DEGRADED|HEALTHY|OPTIMAL",
  "health_score": <integer 0-100>,
  "hang_risk_score": <integer 0-100>,
  "hang_risk_level": "SAFE|LOW|MEDIUM|HIGH|CRITICAL",
  "estimated_time_to_hang": "<e.g. N/A, ~2 hours, ~20 minutes, ~5 minutes, IMMINENT>",
  "summary": "<2 sentence plain-English summary of server state right now>",
  "hang_indicators": [
    { "signal": "<metric or pattern>", "value": "<current value>", "threshold": "<danger threshold>", "severity": "WARNING|CRITICAL" }
  ],
  "high_utilization_reasons": [
    { "resource": "<CPU|Memory|Disk|Network>", "reason": "<specific explanation of what is causing high use>", "culprit": "<process or service name if identifiable>" }
  ],
  "anomalies": [
    { "severity": "CRITICAL|WARNING|INFO", "metric": "<name>", "value": "<val>", "finding": "<explanation>" }
  ],
  "root_cause_analysis": "<paragraph: step-by-step reasoning about what is happening and why>",
  "early_warnings": [
    { "warning": "<specific warning message>", "action": "<what operator must do now>" }
  ],
  "recommendations": [
    { "priority": "IMMEDIATE|SHORT_TERM|LONG_TERM", "action": "<exact Linux command or action>", "rationale": "<why this helps>" }
  ],
  "predicted_risk": "<paragraph: what happens in 30-60 minutes if nothing is done>",
  "positive_observations": ["<thing that looks healthy>"]
}`;

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "HTTP-Referer": "https://syswatch.netlify.app",
        "X-Title": "SysWatch Fleet Monitor",
      },
      body: JSON.stringify({
        model: AI_MODEL,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content: "You are an expert Linux SRE. Always respond with valid JSON only — no markdown fences, no preamble, no explanation outside the JSON object.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(55000),
    });

    const data = await upstream.json();
    if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));

    const text = (data.choices?.[0]?.message?.content) || "";
    const jsonStr = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    if (!jsonStr) throw new Error("AI returned no JSON. Response: " + text.slice(0, 200));

    const result = JSON.parse(jsonStr);
    return json(result);
  } catch (err) {
    console.error("[ai-analyze] Error:", err.message);
    return json({ error: "AI analysis failed", detail: err.message }, 500);
  }
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const config = { path: "/api/ai-analyze" };
