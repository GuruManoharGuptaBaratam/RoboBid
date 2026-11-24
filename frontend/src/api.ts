export type Ev = { seq: number; t: number; type: string; [k: string]: any };
export class ApiError extends Error { constructor(public errors: string[]) { super(errors.join("; ")); } }

async function call(method: string, path: string, body?: unknown) {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.errors ?? [j.detail ?? `HTTP ${r.status}`]);
  return j;
}
export const get = (p: string) => call("GET", p);
export const post = (p: string, b: unknown) => call("POST", p, b);

/** Receive the run's event log over the WebSocket (server streams the recorded engine events). */
export function streamEvents(runId: number): Promise<Ev[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/runs/${runId}`);
    const out: Ev[] = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.error) return reject(new Error(d.error));
      if (d.events) out.push(...d.events);
      if (d.done) { resolve(out); ws.close(); }
    };
    ws.onerror = () => reject(new Error("WebSocket error"));
  });
}
