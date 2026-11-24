"""Pickup-and-delivery insertion heuristic (exhaustive over positions)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Mapping

from .cost import CompositeCost
from .models import Robot, Stop, Task
from .routes import RouteEval, evaluate_route
from .warehouse import Warehouse


@dataclass(frozen=True)
class Candidate:
    stops: tuple[Stop, ...]
    cost: float
    feasible: bool
    reason: str | None


@dataclass
class InsertionResult:
    feasible: bool
    reason: str | None
    base_cost: float
    best_stops: tuple[Stop, ...] | None = None
    best_cost: float | None = None
    best_breakdown: dict[str, float] = field(default_factory=dict)
    n_evaluated: int = 0
    candidates: list[Candidate] = field(default_factory=list)

    @property
    def marginal(self) -> float | None:
        return None if self.best_cost is None else self.best_cost - self.base_cost


def best_insertion(wh: Warehouse, robot: Robot, task: Task, tasks: Mapping[str, Task],
                   cost: CompositeCost, record: bool = True) -> InsertionResult:
    base = evaluate_route(wh, robot, robot.route, tasks)
    base_breakdown = cost.breakdown(base.metrics)
    res = InsertionResult(False, None, cost.total(base.metrics))
    if not task.required <= robot.capabilities:
        res.reason = f"capability: missing {sorted(task.required - robot.capabilities)}"
        return res
    p, d = Stop("pickup", task.id), Stop("delivery", task.id)
    route, L = list(robot.route), len(robot.route)
    reasons: list[str] = []
    all_tasks = {**tasks, task.id: task}
    for i in range(L + 1):
        for j in range(i, L + 1):       # delivery goes after route[i:j]; always after pickup
            cand = tuple(route[:i] + [p] + route[i:j] + [d] + route[j:])
            ev: RouteEval = evaluate_route(wh, robot, cand, all_tasks)
            c = cost.total(ev.metrics)
            res.n_evaluated += 1
            if record:
                res.candidates.append(Candidate(cand, c, ev.feasible, ev.reason))
            if not ev.feasible:
                reasons.append(ev.reason or "?")
            elif res.best_cost is None or c < res.best_cost:   # strict < => deterministic ties
                res.best_stops, res.best_cost = cand, c
                candidate_breakdown = cost.breakdown(ev.metrics)
                res.best_breakdown = {k: candidate_breakdown.get(k, 0.0) - base_breakdown.get(k, 0.0) for k in candidate_breakdown}
                res.feasible = True
    if not res.feasible:
        res.reason = reasons[0] if reasons else "no insertion position"
    return res
