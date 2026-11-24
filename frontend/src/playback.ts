import type { Ev } from "./api";

export type RobotView = { id: string; x: number; y: number; dir: number; activity: string; battery: number; reserve: number;
  capacity: number; policy: string; route: [string, string][]; carrying: string[] };
export type TaskView = { id: string; status: string; px: number; py: number; dx: number; dy: number; robot?: string; created_at: number };
export type Snapshot = { t: number; robots: Record<string, RobotView>; tasks: Record<string, TaskView>;
  auction: Ev | null; lastArrival: Ev | null; feed: Ev[] };

const FEED = new Set(["task_arrived", "task_assigned", "task_unassigned", "pickup_complete", "task_completed", "battery_threshold"]);

/** Pure function of (event log, time): the UI shows only what the engine recorded. */
export function snapshotAt(events: Ev[], t: number): Snapshot {
  const robots: Record<string, RobotView> = {}; const tasks: Record<string, TaskView> = {};
  const legs: Record<string, Ev | null> = {};
  let auction: Ev | null = null, lastArrival: Ev | null = null; const feed: Ev[] = [];
  for (const e of events) {
    if (e.t > t) break;
    switch (e.type) {
      case "init":
        for (const r of e.robots) { robots[r.id] = { id: r.id, x: r.x, y: r.y, dir: 0, activity: "idle", battery: r.battery, reserve: r.reserve, capacity: r.capacity, policy: r.policy, route: [], carrying: [] }; legs[r.id] = null; }
        for (const k of e.tasks) tasks[k.id] = { id: k.id, status: "hidden", px: k.px, py: k.py, dx: k.dx, dy: k.dy, created_at: k.created_at };
        break;
      case "task_arrived": tasks[e.task.id].status = "unassigned"; lastArrival = e; break;
      case "auction_close": auction = e; break;
      case "task_unassigned": tasks[e.task_id].status = "unassigned"; break;
      case "task_assigned": tasks[e.task_id].status = "assigned"; tasks[e.task_id].robot = e.robot_id; robots[e.robot_id].route = e.route; break;
      case "leg_start": legs[e.robot_id] = e; robots[e.robot_id].activity = `to ${e.stop[0]} ${e.stop[1]}`; break;
      case "arrived": { const r = robots[e.robot_id]; r.x = e.location[0]; r.y = e.location[1]; r.battery = e.battery; legs[e.robot_id] = null; r.activity = `${e.stop[0] === "pickup" ? "loading" : "unloading"} ${e.stop[1]}`; break; }
      case "pickup_complete": tasks[e.task_id].status = "in_progress"; robots[e.robot_id].route = e.route; robots[e.robot_id].carrying.push(e.task_id); break;
      case "task_completed": tasks[e.task_id].status = "completed"; robots[e.robot_id].route = e.route; robots[e.robot_id].carrying = robots[e.robot_id].carrying.filter((x) => x !== e.task_id); break;
      case "robot_idle": robots[e.robot_id].activity = "idle"; break;
    }
    if (FEED.has(e.type)) feed.push(e);
  }
  for (const id in legs) {
    const l = legs[id]; if (!l) continue; const r = robots[id];
    const span = l.t_end - l.t; const f = span <= 0 ? 1 : Math.min(1, Math.max(0, (t - l.t) / span));
    const n = l.path.length - 1; const s = f * n; const i = Math.min(n - 1, Math.floor(s));
    if (n >= 1) {
      const a = l.path[i], b = l.path[i + 1], u = s - i;
      r.x = a[0] + (b[0] - a[0]) * u; r.y = a[1] + (b[1] - a[1]) * u; r.dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    r.battery = l.battery - l.energy * f;
  }
  return { t, robots, tasks, auction, lastArrival, feed: feed.slice(-12) };
}

export function bfsPath(layout: string[], a: [number, number], b: [number, number]): [number, number][] {
  const key = (x: number, y: number) => y * 1000 + x; const prev = new Map<number, number>(); const q: [number, number][] = [a];
  prev.set(key(...a), -1);
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h]; if (x === b[0] && y === b[1]) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (ny < 0 || ny >= layout.length || nx < 0 || nx >= layout[0].length || layout[ny][nx] === "#" || prev.has(key(nx, ny))) continue;
      prev.set(key(nx, ny), key(x, y)); q.push([nx, ny]);
    }
  }
  const out: [number, number][] = []; let k = key(...b);
  if (!prev.has(k)) return out;
  while (k !== -1) { out.push([k % 1000, Math.floor(k / 1000)]); k = prev.get(k)!; }
  return out.reverse();
}

/** Human-readable "why did X win" assembled strictly from recorded auction data. */
export function explainAuction(a: Ev): string[] {
  const out: string[] = []; const bids: any[] = a.bids; const ok = bids.filter((b) => b.feasible);
  if (!a.winner) return [`${a.task_id} was left unassigned: ${a.reason}`];
  const w = bids.find((b) => b.robot_id === a.winner);
  out.push(`${a.winner} won ${a.task_id} under ${a.rule} / ${a.mechanism}: ${a.reason}.`);
  if (w.true_marginal != null) out.push(`${a.winner}'s marginal cost = new route cost ${w.new_cost} − current route cost ${w.base_cost} = ${w.true_marginal}; it reported ${w.reported} (policy ${w.policy}).`);
  for (const b of bids) if (!b.feasible) out.push(`${b.robot_id} was infeasible: ${b.reason}.`);
  for (const b of ok) if (b.robot_id !== a.winner) out.push(`${b.robot_id} lost with reported bid ${b.reported} (true marginal ${b.true_marginal}).`);
  const truth = [...ok].sort((x, y) => x.true_marginal - y.true_marginal || x.robot_id.localeCompare(y.robot_id))[0];
  const near = [...ok].sort((x, y) => (x.nearest_distance ?? 1e9) - (y.nearest_distance ?? 1e9) || x.robot_id.localeCompare(y.robot_id))[0];
  if (truth && truth.robot_id !== a.winner) out.push(`With truthful reporting, ${truth.robot_id} (true marginal ${truth.true_marginal}) would have won instead — a bidding policy changed this outcome.`);
  if (near && near.robot_id !== a.winner) out.push(`A nearest-eligible rule would have chosen ${near.robot_id} (distance ${near.nearest_distance}) instead of ${a.winner}.`);
  else if (near) out.push(`A nearest-eligible rule would also have chosen ${near.robot_id}.`);
  if (a.utilities && a.winner in a.utilities) out.push(`Winner utility ${a.utilities[a.winner]}${a.payment != null ? ` (payment ${a.payment} − true cost ${w.true_marginal})` : " (task reward − true cost; no payment in this mechanism)"}.`);
  return out;
}
