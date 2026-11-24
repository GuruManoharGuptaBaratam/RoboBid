import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ApiError, Ev, post } from "./api";
import { Snapshot, explainAuction } from "./playback";

const f = (n: any, d = 2) => (typeof n === "number" ? (Math.round(n * 10 ** d) / 10 ** d).toString() : n ?? "—");
const PALETTE = ["#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#0d9488"];

export const Num = ({ l, v, on, step = 1 }: { l: string; v: number; on: (n: number) => void; step?: number }) =>
  <div><span className="lbl">{l}</span><input className="inp" type="number" step={step} value={v} onChange={(e) => on(Number(e.target.value))} /></div>;
export const Sel = ({ l, v, on, opts }: { l: string; v: string; on: (s: string) => void; opts: string[] }) =>
  <div><span className="lbl">{l}</span><select className="inp" value={v} onChange={(e) => on(e.target.value)}>{opts.map((o) => <option key={o}>{o}</option>)}</select></div>;

/* ----------------------------- Configuration ----------------------------- */
export function ConfigPanel({ cfg, set, mode, setMode, pending }: any) {
  const u = (k: string) => (v: any) => set({ ...cfg, [k]: v });
  const manual = cfg.robots.length > 0 || cfg.tasks.length > 0;
  return (
    <div className="card p-3 text-sm space-y-1">
      <h3 className="font-semibold">Configuration</h3>
      <div className="grid grid-cols-2 gap-x-2">
        <Num l="Seed" v={cfg.seed} on={u("seed")} /><Num l="Robots" v={cfg.n_robots} on={u("n_robots")} />
        <Num l="Tasks" v={cfg.n_tasks} on={u("n_tasks")} /><Num l="Capacity" v={cfg.capacity} on={u("capacity")} />
        <Num l="Battery low" v={cfg.battery_low} on={u("battery_low")} /><Num l="Battery high" v={cfg.battery_high} on={u("battery_high")} />
        <Num l="Reserve" v={cfg.reserve} on={u("reserve")} /><Num l="Service time" v={cfg.service_time} on={u("service_time")} />
        <Num l="Speed" v={cfg.speed} on={u("speed")} step={0.1} /><Num l="Energy / dist (e_d)" v={cfg.energy_per_distance} on={u("energy_per_distance")} step={0.1} />
      </div>
      <Sel l="Task distribution" v={cfg.task_distribution} on={u("task_distribution")} opts={["uniform", "clustered"]} />
      <Sel l="Arrival" v={cfg.arrival} on={u("arrival")} opts={["batch", "poisson"]} />
      <Sel l="Robot placement" v={cfg.robot_placement} on={u("robot_placement")} opts={["spread", "clustered"]} />
      <Sel l="Allocation policy" v={cfg.allocator} on={u("allocator")} opts={["marginal_cost_auction", "nearest_eligible"]} />
      <Sel l="Mechanism (settlement)" v={cfg.mechanism} on={u("mechanism")} opts={["cost_minimization", "first_price", "second_price"]} />
      <Sel l="Default bidding policy" v={cfg.default_policy.type} on={(t) => set({ ...cfg, default_policy: { ...cfg.default_policy, type: t } })} opts={["truthful", "aggressive", "conservative", "markup", "random", "adaptive"]} />
      {cfg.default_policy.type === "markup" && <Num l="Markup multiplier" v={cfg.default_policy.multiplier} on={(m) => set({ ...cfg, default_policy: { ...cfg.default_policy, multiplier: m } })} step={0.05} />}
      <span className="lbl">Cost weights (our model)</span>
      <div className="grid grid-cols-3 gap-1">
        {["distance", "time", "energy"].map((k) => <div key={k}><span className="text-[10px] text-slate-500">{k}</span>
          <input className="inp" type="number" step="0.1" value={cfg.weights[k]} onChange={(e) => set({ ...cfg, weights: { ...cfg.weights, [k]: Number(e.target.value) } })} /></div>)}
      </div>
      <Num l="Task reward R (cost_minimization utility)" v={cfg.task_reward} on={u("task_reward")} />
      <span className="lbl">Manual scenario {manual && <b className="text-blue-600">(overrides generated)</b>}</span>
      <div className="flex gap-1">
        {[["none", "Off"], ["robot", "+ Robot"], ["task", "+ Task"]].map(([m, t]) =>
          <button key={m} className={`btn flex-1 ${mode === m ? "btn-primary" : ""}`} onClick={() => setMode(m)}>{t}</button>)}
      </div>
      {mode === "robot" && <p className="text-xs text-slate-500">Click a map cell to place a robot.</p>}
      {mode === "task" && <p className="text-xs text-slate-500">{pending ? `Pickup (${pending[0]},${pending[1]}) set — click the delivery cell.` : "Click pickup cell, then delivery cell."}</p>}
      {cfg.robots.map((r: any, i: number) => <div key={i} className="flex justify-between text-xs"><span>Robot R{i + 1} @ ({r.x},{r.y})</span>
        <button className="text-red-600" onClick={() => set({ ...cfg, robots: cfg.robots.filter((_: any, j: number) => j !== i) })}>remove</button></div>)}
      {cfg.tasks.map((t: any, i: number) => <div key={i} className="flex justify-between text-xs"><span>Task {i + 1}: ({t.px},{t.py})→({t.dx},{t.dy})</span>
        <button className="text-red-600" onClick={() => set({ ...cfg, tasks: cfg.tasks.filter((_: any, j: number) => j !== i) })}>remove</button></div>)}
      {manual && <button className="btn w-full" onClick={() => set({ ...cfg, robots: [], tasks: [] })}>Clear manual items</button>}
    </div>
  );
}

/* ------------------------------- Inspector ------------------------------- */
export function Inspector({ snap, sel, events, run }: { snap: Snapshot; sel: any; events: Ev[]; run: any }) {
  if (!sel) return <div className="card p-3 text-sm text-slate-500">Click a robot or task on the map to inspect it.</div>;
  if (sel.kind === "robot") {
    const r = snap.robots[sel.id]; if (!r) return null;
    const hist = events.filter((e) => e.type === "auction_close" && e.t <= snap.t && e.bids.some((b: any) => b.robot_id === r.id)).slice(-6).reverse();
    const pr = run?.metrics?.per_robot?.[r.id];
    return (
      <div className="card p-3 text-sm space-y-1">
        <h3 className="font-semibold">Robot {r.id}</h3>
        <div>Activity: <b>{r.activity}</b> · Position ({f(r.x, 1)}, {f(r.y, 1)})</div>
        <div>Battery <b>{f(r.battery, 1)}</b> / reserve {r.reserve} · capacity {r.capacity} · policy {r.policy}</div>
        <div>Carrying: {r.carrying.join(", ") || "—"}</div>
        <div>Planned route: {r.route.length ? r.route.map(([k, t]) => `${k[0].toUpperCase()}${t.replace("T", "")}`).join(" → ") : "—"}</div>
        {pr && <div className="text-xs text-slate-600 border-t pt-1">Run totals: distance {f(pr.distance)}, energy {f(pr.energy)}, tasks {pr.tasks_completed}, utility {f(pr.utility)}, predicted cost {f(pr.predicted_cost)} vs actual {f(pr.actual_cost)}</div>}
        <div className="text-xs font-semibold mt-1">Recent auctions</div>
        {hist.map((e) => { const b = e.bids.find((x: any) => x.robot_id === r.id); return <div key={e.seq} className="text-xs">
          {e.task_id}: {b.feasible ? `bid ${b.reported} (marginal ${b.true_marginal}, ${b.n_evaluated} insertions)` : `infeasible – ${b.reason}`} {e.winner === r.id && <b className="text-green-700">· WON</b>}</div>; })}
      </div>
    );
  }
  const t = snap.tasks[sel.id]; if (!t) return null;
  const hist = events.filter((e) => e.type === "auction_close" && e.task_id === t.id && e.t <= snap.t);
  return (
    <div className="card p-3 text-sm space-y-1">
      <h3 className="font-semibold">Task {t.id}</h3>
      <div>Status: <b>{t.status}</b> · Robot: {t.robot ?? "—"}</div>
      <div>Pickup ({t.px},{t.py}) → Delivery ({t.dx},{t.dy}) · created t={t.created_at}</div>
      <div className="text-xs font-semibold mt-1">Assignment history</div>
      {hist.map((e) => <div key={e.seq} className="text-xs">t={f(e.t)}{e.retry ? " (retry)" : ""}: {e.winner ? `→ ${e.winner}` : "unassigned"} — {e.reason}</div>)}
    </div>
  );
}

/* ---------------------------- Auction Inspector --------------------------- */
export function AuctionInspector({ events }: { events: Ev[] }) {
  const auctions = useMemo(() => events.filter((e) => e.type === "auction_close"), [events]);
  const [seq, setSeq] = useState<number | null>(null);
  const a = auctions.find((x) => x.seq === seq) ?? auctions[0];
  if (!a) return <div className="card p-4 text-sm text-slate-500">Run a scenario to inspect auctions.</div>;
  const data = a.bids.map((b: any) => ({ robot: b.robot_id, reported: b.reported ?? 0, true: b.true_marginal ?? 0 }));
  return (
    <div className="grid grid-cols-12 gap-3">
      <div className="card col-span-3 p-2 max-h-[75vh] overflow-auto">
        {auctions.map((x) => <button key={x.seq} onClick={() => setSeq(x.seq)} className={`block w-full text-left text-xs px-2 py-1 rounded ${x.seq === a.seq ? "bg-blue-50" : "hover:bg-slate-50"}`}>
          t={f(x.t, 1)} · {x.task_id} → {x.winner ?? "unassigned"}{x.retry ? " (retry)" : ""}</button>)}
      </div>
      <div className="col-span-9 space-y-3">
        <div className="card p-3">
          <h3 className="font-semibold mb-1">Why did {a.winner ?? "no robot"} win {a.task_id}?</h3>
          <ul className="list-disc ml-5 text-sm space-y-0.5">{explainAuction(a).map((s, i) => <li key={i}>{s}</li>)}</ul>
          <p className="text-xs text-slate-500 mt-2">Computed in {f(a.compute_ms, 2)} ms · mechanism {a.mechanism} · payment {f(a.payment)}</p>
        </div>
        <div className="card p-3 overflow-auto">
          <table className="w-full"><thead><tr><th>Robot</th><th>Feasible</th><th>Policy</th><th>Base cost</th><th>New cost</th><th>True marginal</th><th>Reported</th><th>Breakdown</th><th>Insertions</th><th>Best route</th></tr></thead>
            <tbody>{a.bids.map((b: any) => <tr key={b.robot_id} className={b.robot_id === a.winner ? "bg-green-50" : ""}>
              <td>{b.robot_id}{b.robot_id === a.winner && " 🏆"}</td><td>{b.feasible ? "yes" : <span className="text-red-600">{b.reason}</span>}</td><td>{b.policy}</td>
              <td>{f(b.base_cost)}</td><td>{f(b.new_cost)}</td><td>{f(b.true_marginal)}</td><td>{f(b.reported)}</td>
              <td className="text-xs">{Object.entries(b.breakdown ?? {}).map(([k, v]) => `${k} ${f(v as number)}`).join(", ")}</td><td>{b.n_evaluated}</td>
              <td className="text-xs">{b.committed && <i>[{b.committed.join(" ")}] </i>}{b.route?.map((s: string[]) => `${s[0][0].toUpperCase()}${s[1].replace("T", "")}`).join("→")}</td></tr>)}</tbody></table>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="card p-3 h-64"><div className="text-xs font-semibold mb-1">Bid comparison</div>
            <ResponsiveContainer width="100%" height="90%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="robot" /><YAxis /><Tooltip /><Legend />
              <Bar dataKey="true" name="true marginal cost" fill="#94a3b8" /><Bar dataKey="reported" name="reported bid" fill="#2563eb" /></BarChart></ResponsiveContainer></div>
          <div className="card p-3 max-h-64 overflow-auto text-xs"><div className="font-semibold mb-1">Top candidate routes per robot (relative to its planning position)</div>
            {a.bids.map((b: any) => <div key={b.robot_id} className="mb-1"><b>{b.robot_id}</b> ({b.n_candidates} candidates)
              {b.candidates.map((c: any, i: number) => <div key={i} className={c.feasible ? "" : "text-red-600"}>
                {c.route.map((s: string[]) => `${s[0][0].toUpperCase()}${s[1].replace("T", "")}`).join("→")} · cost {f(c.cost)}{c.feasible ? "" : ` ✕ ${c.reason}`}</div>)}</div>)}</div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Game Theory Lab --------------------------- */
export function GameLab({ cfg, setCfg, run }: any) {
  const [res, setRes] = useState<any>(null); const [nash, setNash] = useState<any>(null);
  const [err, setErr] = useState<string[]>([]); const [grid, setGrid] = useState("0.6,0.8,1,1.2,1.5,2");
  const robots: string[] = run?.resolved?.robots?.map((r: any) => r.id) ?? [];
  const [focal, setFocal] = useState("R1");
  const g = () => grid.split(",").map(Number).filter((x) => !isNaN(x));
  const go = async (fn: () => Promise<void>) => { setErr([]); try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.errors : [String(e)]); } };
  const m = run?.metrics;
  return (
    <div className="grid grid-cols-12 gap-3">
      <div className="card col-span-5 p-3 text-sm space-y-2">
        <h3 className="font-semibold">Model definitions (what the numbers mean)</h3>
        <p><b>Information.</b> Robot <i>i</i> privately knows its true marginal cost c<sub>i</sub> = cost(route + task) − cost(route). The auctioneer sees only reported bids b<sub>i</sub>.</p>
        <p><b>Action.</b> A bidding policy maps c<sub>i</sub> → b<sub>i</sub> ≥ 0: truthful b=c · markup b=m·c+o · aggressive m=0.8 · conservative m=1.25 · random m~U(lo,hi) · adaptive (m ±step after win/loss).</p>
        <p><b>Winner.</b> Lowest feasible reported bid (ties → lowest id). Infeasible robots (reachability, capability, capacity, precedence, battery reserve) cannot bid.</p>
        <p><b>Payoff.</b> cost_minimization: no payment, u = R − c if win else 0. first_price: paid own bid, u = b − c. second_price: paid 2nd-lowest bid, u = p − c. Utilities use <i>true</i> cost.</p>
        <p className="text-xs text-slate-600">Truthful bidding is dominant in a one-shot second-price auction with independent private costs. Here auctions are sequential and costs depend on earlier wins, so that guarantee is <b>not</b> assumed — test it below. An “equilibrium” is reported only if the grid check finds no profitable unilateral deviation.</p>
        <h4 className="font-semibold pt-1">Per-robot bidding policy</h4>
        {robots.length === 0 && <p className="text-xs text-slate-500">Run once to list robots.</p>}
        {robots.map((id) => <div key={id} className="flex items-center gap-2"><span className="w-8">{id}</span>
          <select className="inp" value={cfg.policies[id]?.type ?? "(default)"} onChange={(e) => { const p = { ...cfg.policies }; if (e.target.value === "(default)") delete p[id]; else p[id] = { type: e.target.value, multiplier: 1, offset: 0, low: 0.8, high: 1.2, step: 0.05 }; setCfg({ ...cfg, policies: p }); }}>
            {["(default)", "truthful", "aggressive", "conservative", "random", "adaptive"].map((o) => <option key={o}>{o}</option>)}</select></div>)}
      </div>
      <div className="col-span-7 space-y-3">
        {m && <div className="grid grid-cols-2 gap-3">
          <div className="card p-3"><div className="text-xs font-semibold mb-1">Utility by robot (current run)</div><div className="h-48"><ResponsiveContainer><BarChart data={Object.entries(m.per_robot).map(([k, v]: any) => ({ robot: k, utility: v.utility }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="robot" /><YAxis /><Tooltip /><Bar dataKey="utility" fill="#7c3aed" /></BarChart></ResponsiveContainer></div></div>
          <div className="card p-3"><div className="text-xs font-semibold mb-1">Win rate &amp; utility by strategy</div>
            <table className="w-full"><thead><tr><th>Policy</th><th>Robots</th><th>Wins</th><th>Utility</th></tr></thead><tbody>
              {Object.entries(m.by_policy).map(([k, v]: any) => <tr key={k}><td>{k}</td><td>{v.robots}</td><td>{v.wins}</td><td>{f(v.utility)}</td></tr>)}</tbody></table>
            <p className="text-xs text-slate-500 mt-1">Fleet actual cost {f(m.actual_cost)} · total utility {f(m.total_utility)} — compare across mechanisms/policies to see whether individual and fleet incentives align.</p></div></div>}
        <div className="card p-3 text-sm space-y-2">
          <h3 className="font-semibold">Best-response &amp; equilibrium check (grid-restricted)</h3>
          <div className="flex gap-2 items-end"><div><span className="lbl">Focal robot</span><select className="inp" value={focal} onChange={(e) => setFocal(e.target.value)}>{(robots.length ? robots : ["R1"]).map((r) => <option key={r}>{r}</option>)}</select></div>
            <div className="flex-1"><span className="lbl">Markup grid</span><input className="inp" value={grid} onChange={(e) => setGrid(e.target.value)} /></div>
            <button className="btn btn-primary" onClick={() => go(async () => setRes(await post("/api/best-response", { base: cfg, focal, grid: g(), others: 1 })))}>Best response</button>
            <button className="btn" onClick={() => go(async () => setNash(await post("/api/nash-check", { base: cfg, grid: g(), profile: 1 })))}>Nash check</button></div>
          {err.map((e, i) => <p key={i} className="text-red-600 text-xs">{e}</p>)}
          {res && <><div className="h-48"><ResponsiveContainer><LineChart data={res}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="multiplier" /><YAxis /><Tooltip /><Legend />
            <Line dataKey="focal_utility" name="focal utility" stroke="#2563eb" /><Line dataKey="fleet_actual_cost" name="fleet actual cost" stroke="#dc2626" /></LineChart></ResponsiveContainer></div>
            <p className="text-xs">Best multiplier for {focal}: <b>{res.find((r: any) => r.is_best_response)?.multiplier}</b> (others truthful). If the best response ≠ 1.0 while fleet cost rises, individual and fleet incentives diverge.</p></>}
          {nash && <div className="text-xs space-y-1"><p><b>{nash.verdict}</b></p>
            {nash.profitable_deviations.slice(0, 6).map((d: any, i: number) => <p key={i}>{d.robot} → ×{d.multiplier}: utility +{f(d.utility_gain)}, fleet cost {d.fleet_cost_change >= 0 ? "+" : ""}{f(d.fleet_cost_change)}</p>)}
            <ul className="list-disc ml-4 text-slate-500">{nash.caveats.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul></div>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Experiments & Insights ------------------------- */
const METRICS = ["total_distance", "makespan", "mean_completion", "total_energy", "jain_balance", "completed", "unassigned", "compute_ms", "n_evaluated", "total_utility", "actual_cost"];
export function Experiments({ cfg, run, runs, onReplay }: any) {
  const [axis, setAxis] = useState("n_robots"); const [vals, setVals] = useState("2,4,6"); const [nseeds, setNseeds] = useState(5);
  const [metric, setMetric] = useState("total_distance"); const [out, setOut] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string[]>([]);
  const go = async () => {
    setBusy(true); setErr([]);
    try {
      const values = vals.split(",").map((s) => s.trim()).map((s) => (isNaN(Number(s)) ? s : Number(s)));
      const r = await post("/api/experiments", { base: { ...cfg, robots: [], tasks: [] }, axis, values, seeds: Array.from({ length: nseeds }, (_, i) => i + 1), allocators: ["marginal_cost_auction", "nearest_eligible"] });
      setOut(r.summary);
    } catch (e) { setErr(e instanceof ApiError ? e.errors : [String(e)]); } finally { setBusy(false); }
  };
  const chart = useMemo(() => {
    if (!out) return []; const by: Record<string, any> = {};
    for (const r of out) { by[r.value] ??= { value: String(r.value) }; by[r.value][r.allocator] = r[`${metric}_mean`]; }
    return Object.values(by);
  }, [out, metric]);
  const m = run?.metrics;
  return (
    <div className="space-y-3">
      {m && <div className="grid grid-cols-3 gap-3">
        <div className="card p-3 col-span-1 text-sm"><h3 className="font-semibold mb-1">Current run (measured)</h3>
          <table className="w-full"><tbody>{["total_distance", "makespan", "mean_completion", "max_completion", "total_energy", "min_battery", "jain_balance", "completed", "unassigned", "predicted_cost", "actual_cost", "cost_error", "compute_ms", "n_evaluated", "n_auctions", "cache_hits", "cache_misses"].map((k) => <tr key={k}><td>{k}</td><td>{f(m[k])}</td></tr>)}</tbody></table>
          <p className="text-xs text-slate-500 mt-1">predicted = Σ marginal bids. With deterministic execution and no congestion model, cost_error ≈ 0 by construction; it becomes informative only once delays/congestion are modelled.</p></div>
        <div className="card p-3 h-72"><div className="text-xs font-semibold mb-1">Distance &amp; workload by robot</div><ResponsiveContainer><BarChart data={Object.entries(m.per_robot).map(([k, v]: any) => ({ robot: k, distance: v.distance, tasks: v.tasks_completed }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="robot" /><YAxis /><Tooltip /><Legend /><Bar dataKey="distance" fill="#2563eb" /><Bar dataKey="tasks" fill="#16a34a" /></BarChart></ResponsiveContainer></div>
        <div className="card p-3 h-72"><div className="text-xs font-semibold mb-1">Predicted vs actual cost &amp; battery</div><ResponsiveContainer><BarChart data={Object.entries(m.per_robot).map(([k, v]: any) => ({ robot: k, predicted: v.predicted_cost, actual: v.actual_cost, min_battery: v.min_battery }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="robot" /><YAxis /><Tooltip /><Legend /><Bar dataKey="predicted" fill="#94a3b8" /><Bar dataKey="actual" fill="#f59e0b" /><Bar dataKey="min_battery" fill="#0d9488" /></BarChart></ResponsiveContainer></div>
      </div>}
      <div className="card p-3 text-sm">
        <h3 className="font-semibold">Controlled sweep: marginal-cost auction vs nearest-eligible (identical seeds)</h3>
        <div className="flex flex-wrap gap-2 items-end">
          <Sel l="Axis (one at a time)" v={axis} on={setAxis} opts={["n_robots", "n_tasks", "task_distribution", "robot_placement", "battery", "reserve", "capacity", "arrival_rate", "mechanism", "policy_multiplier"]} />
          <div><span className="lbl">Values (comma-separated)</span><input className="inp" value={vals} onChange={(e) => setVals(e.target.value)} /></div>
          <Num l="Seeds" v={nseeds} on={setNseeds} /><Sel l="Chart metric" v={metric} on={setMetric} opts={METRICS} />
          <button className="btn btn-primary" disabled={busy} onClick={go}>{busy ? "Running…" : "Run sweep"}</button></div>
        <p className="text-xs text-slate-500 mt-1">Other settings come from the Configuration panel (manual items ignored). Results are measured on simulated scenarios, not general proofs.</p>
        {err.map((e, i) => <p key={i} className="text-red-600 text-xs">{e}</p>)}
        {out && <div className="grid grid-cols-2 gap-3 mt-2">
          <div className="h-64"><ResponsiveContainer><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="value" /><YAxis /><Tooltip /><Legend />
            <Bar dataKey="marginal_cost_auction" fill="#2563eb" /><Bar dataKey="nearest_eligible" fill="#f59e0b" /></BarChart></ResponsiveContainer></div>
          <div className="overflow-auto max-h-64"><table className="w-full"><thead><tr><th>Policy</th><th>Value</th><th>Distance</th><th>Makespan</th><th>Done</th><th>Unassigned</th><th>Balance</th></tr></thead>
            <tbody>{out.map((r, i) => <tr key={i}><td>{r.allocator}</td><td>{String(r.value)}</td><td>{f(r.total_distance_mean)} ±{f(r.total_distance_std)}</td><td>{f(r.makespan_mean)}</td><td>{f(r.completed_mean, 1)}</td><td>{f(r.unassigned_mean, 1)}</td><td>{f(r.jain_balance_mean)}</td></tr>)}</tbody></table></div></div>}
      </div>
      <div className="card p-3 text-sm"><h3 className="font-semibold mb-1">Recorded runs (replay / export)</h3>
        <table className="w-full"><thead><tr><th>#</th><th>Allocator</th><th>Mechanism</th><th>Seed</th><th>Robots</th><th>Tasks</th><th>Makespan</th><th>Distance</th><th></th></tr></thead>
          <tbody>{runs.map((r: any) => <tr key={r.id}><td>{r.id}</td><td>{r.allocator}</td><td>{r.mechanism}</td><td>{r.seed}</td><td>{r.n_robots}</td><td>{r.n_tasks}</td><td>{f(r.makespan)}</td><td>{f(r.total_distance)}</td>
            <td className="space-x-2"><button className="text-blue-600" onClick={() => onReplay(r.id)}>replay</button><a className="text-blue-600" href={`/api/runs/${r.id}/export?fmt=json`}>JSON</a><a className="text-blue-600" href={`/api/runs/${r.id}/export?fmt=csv`}>CSV</a></td></tr>)}</tbody></table></div>
    </div>
  );
}
