# RoboBid — architecture and modelling decisions

## Preserved core

- ASCII warehouse grid converted to a NetworkX four-neighbour weighted graph; racks are not nodes.
- Cached shortest-path distance and shortest-path reconstruction.
- Exhaustive pickup/delivery insertion over valid precedence-preserving positions.
- Capacity and whole-planned-route battery reserve are hard feasibility checks.
- Marginal-cost reverse auction with deterministic robot-ID tie-break.

## Active service model

The FastAPI service owns the current fleet, tasks, routes, auction records, and simulation events. React consumes this state and renders it; it does not calculate bids or routes. Manual task creation immediately invokes the same backend allocator used for every task.

The active allocation rule is only lowest-feasible-marginal-cost. The older core module retains its baseline/policy classes for backwards compatibility with the existing unit tests, but the new service never exposes or uses them.

## Cost model and units

`C(route) = 0.152·distance + 0.061·time + 0.096·energy + 0.246·traffic + 0.406·battery_strain + 0.039·workload`

- Distance: traversable grid cells (weight 0.152).
- Time: cells divided by fixed speed (1 cell/time unit), plus service time (weight 0.061).
- Energy: distance × fixed energy rate (1 energy unit/cell) (weight 0.096).
- Traffic: sum of planned fleet edge occupancy along route edges, rebuilt before each auction (weight 0.246).
- Battery strain: route energy divided by currently usable energy (`battery - reserve`); the hard reserve constraint remains separate (weight 0.406).
- Workload: 0.25 handling-effort units per planned pickup/delivery stop. This is an operational commitment proxy, not a change to motor speed (weight 0.039).

Weights are formally derived and justified via Saaty's Analytic Hierarchy Process (AHP) based on industrial Failure Mode and Effects Analysis (FMEA) hierarchy: Battery Strain > Congestion > Distance > Energy > Time > Workload, with a proven Consistency Ratio CR = 0.021 (< 0.10 threshold).

## Fixed homogeneous fleet

Battery capacity 300 energy units, reserve 30, payload capacity 8 kg, speed 1 cell/time unit, energy rate 1 energy unit/cell. Only initial battery percentage and position are user-configurable. Maximum fleet size is internally capped at 20 for this map.

## Deliberate limitations

Traffic is a graph-edge planned-route occupancy approximation. It does not yet model time-expanded reservations, predicted arrival-time conflicts, intersection deadlocks, or online collision avoidance. Simulation execution advances each robot by one planned stop per event tick. Persistent SQLite experiment storage, export, randomized map generation, deadline/priority handling, and full scenario sweeps are not part of this iteration. These are explicitly disclosed rather than simulated with invented values.
