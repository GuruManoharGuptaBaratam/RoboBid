# RoboBid

RoboBid is a backend-authoritative warehouse AMR pickup-and-delivery allocation simulator.

## Run locally

### Backend

```bash
cd robobid
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m robobid.run
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite proxy forwards `/api` and `/ws` to port 8000.

## Current model

- Warehouse: NetworkX four-neighbour grid graph; `#` rack cells are non-traversable.
- Route insertion: exhaustive valid pickup/delivery insertion with precedence and capacity checks.
- Auction: one marginal-cost reverse auction; lowest feasible bid wins, deterministic robot-ID tie-break.
- Cost: `C = 1.00·path_cells + 0.05·route_time + 0.10·energy + 0.75·traffic_occupancy + 2.00·battery_strain + 0.05·handling_workload`.
- Battery feasibility: complete candidate route energy must remain above a 30-unit reserve. Battery capacity is fixed at 300 units.
- Homogeneous robot defaults: 8 kg payload capacity, 1 cell/time-unit speed, 1 energy-unit/cell.
- Traffic: graph-edge occupancy is rebuilt from the current planned fleet routes before each auction. It is a static planned-route overlap approximation, not a time-expanded collision-avoidance scheduler.
- Workload: adds handling/service effort and existing stops are included in route cost; physical robot speed remains unchanged.

All coefficients and assumptions are simulator parameters, not proprietary industrial algorithms.

## Scope / known limitations

The existing tested graph, shortest-path cache, exhaustive insertion, hard battery reserve, payload capacity and marginal-cost auction are preserved. This iteration adds a FastAPI state service, manual robot/task operations, route execution stepping, live event state, and a React Three Fiber warehouse view. It does not yet implement persistent SQLite run history, random warehouse generation, advanced time-window traffic prediction, task deadlines/priority, heterogeneous capability catalogs, CSV/JSON experiment exports, or a true continuous-time multi-robot collision scheduler. The UI's Step event advances each robot by one next stop; use it repeatedly to complete all route work.
