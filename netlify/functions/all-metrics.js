// netlify/functions/all-metrics.js
// Fetches metrics from every server defined in SERVERS env var in parallel.
//
// Set in Netlify → Environment Variables:
//   SERVERS = [
//     {"name":"web-01","url":"http://1.2.3.4:4000","key":"mysecretkey123"},
//     {"name":"db-01", "url":"http://1.2.3.5:4000","key":"mysecretkey123"},
//     {"name":"app-01","url":"http://1.2.3.6:4000","key":"mysecretkey123"}
//   ]

export default async () => {
  let servers;
  try {
    servers = JSON.parse(process.env.SERVERS || "[]");
  } catch {
    return json({ error: "SERVERS env var is not valid JSON" }, 500);
  }

  if (!servers.length) {
    return json({ error: "No servers configured. Add SERVERS to Netlify env vars." }, 500);
  }

  // Fetch all servers in parallel (5s timeout per server)
  const results = await Promise.all(
    servers.map(async (srv) => {
      const base = { name: srv.name, url: srv.url };
      try {
        const res = await fetch(`${srv.url}/metrics`, {
          headers: { "X-API-Key": srv.key },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        return { ...base, status: "live", data, fetchedAt: Date.now() };
      } catch (err) {
        return { ...base, status: "error", error: err.message, fetchedAt: Date.now() };
      }
    })
  );

  return json({ servers: results, fetchedAt: Date.now() });
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const config = { path: "/api/all-metrics" };
