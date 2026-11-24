"""Route evaluation + hard feasibility checks (separate from cost weighting)."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Mapping, Sequence

from .cost import RouteMetrics
from .models import Robot, Stop, Task
from .warehouse import Warehouse


@dataclass(frozen=True)
class RouteEval:
    feasible: bool
    reason: str | None
    metrics: RouteMetrics


def evaluate_route(wh: Warehouse, robot: Robot, stops: Sequence[Stop],
                   tasks: Mapping[str, Task]) -> RouteEval:
    loc, dist, svc, congestion = robot.location, 0.0, 0.0, 0.0
    load = sum(tasks[t].payload for t in robot.onboard)
    onboard = set(robot.onboard)
    reason: str | None = None

    def fail(r: str):
        nonlocal reason
        reason = reason or r

    for s in stops:
        t = tasks[s.task_id]
        target = t.pickup if s.kind == "pickup" else t.delivery
        d = wh.distance(loc, target)
        try:
            path = wh.shortest_path(loc, target)
            congestion += sum(float(wh.graph.edges[a, b].get("traffic", 0.0)) for a, b in zip(path, path[1:]))
        except (ValueError, KeyError):
            pass
        if math.isinf(d):
            fail(f"unreachable: {target} from {loc}")
            d = 0.0
        dist, loc, svc = dist + d, target, svc + t.service_time
        if s.kind == "pickup":
            load += t.payload
            onboard.add(t.id)
            if load > robot.capacity:
                fail(f"capacity exceeded ({load}>{robot.capacity})")
        else:
            if t.id not in onboard:
                fail(f"precedence: delivery of {t.id} before pickup")
            onboard.discard(t.id)
            load -= t.payload

    energy = robot.energy_per_distance * dist
    if energy > robot.battery - robot.reserve:
        fail(f"battery: need {energy:.1f}, usable {robot.battery - robot.reserve:.1f}")
    # Reserve pressure rises nonlinearly as the robot approaches its reserve.
    usable = max(1.0, robot.battery - robot.reserve)
    strain = energy / usable
    m = RouteMetrics(dist, dist / robot.speed, svc, energy, congestion,
                     strain, svc + len(stops) * 0.25)
    return RouteEval(reason is None, reason, m)
