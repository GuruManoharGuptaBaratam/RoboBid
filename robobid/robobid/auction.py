"""Allocation mechanisms. Allocators are pure (no mutation); commit() applies a result."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Mapping, Protocol, Sequence

from .cost import CompositeCost
from .insertion import InsertionResult, best_insertion
from .models import Robot, Task
from .warehouse import Warehouse


class BiddingPolicy(Protocol):
    name: str
    def report(self, true_marginal: float) -> float: ...


class Truthful:
    name = "truthful"
    def report(self, m): return m


@dataclass(frozen=True)
class Markup:
    """reported = multiplier * true + offset. Winner chosen on REPORTED bid."""
    multiplier: float = 1.0
    offset: float = 0.0
    @property
    def name(self): return f"markup(x{self.multiplier},+{self.offset})"
    def report(self, m): return self.multiplier * m + self.offset


@dataclass
class Bid:
    robot_id: str
    feasible: bool
    reason: str | None
    true_marginal: float | None
    reported: float | None
    base_cost: float
    new_cost: float | None
    breakdown: dict[str, float]
    n_evaluated: int
    insertion: InsertionResult | None = field(repr=False, default=None)


@dataclass
class AuctionRecord:
    task_id: str
    rule: str
    bids: list[Bid]
    winner: str | None
    reason: str
    compute_ms: float


class Allocator(Protocol):
    name: str
    def allocate(self, wh: Warehouse, robots: Sequence[Robot], task: Task,
                 tasks: Mapping[str, Task], cost: CompositeCost) -> AuctionRecord: ...


def _evaluate(wh, robots, task, tasks, cost, policies):
    bids = []
    for r in robots:
        ins = best_insertion(wh, r, task, tasks, cost)
        pol = policies.get(r.id, Truthful())
        rep = pol.report(ins.marginal) if ins.feasible else None
        bids.append(Bid(r.id, ins.feasible, ins.reason, ins.marginal, rep, ins.base_cost,
                        ins.best_cost, ins.best_breakdown, ins.n_evaluated, ins))
    return bids


class MarginalCostAuction:
    """Sequential single-item reverse auction; lowest feasible reported bid wins."""
    name = "marginal_cost_auction"

    def __init__(self, policies: Mapping[str, BiddingPolicy] | None = None):
        self.policies = dict(policies or {})

    def allocate(self, wh, robots, task, tasks, cost):
        t0 = time.perf_counter()
        bids = _evaluate(wh, robots, task, tasks, cost, self.policies)
        ok = [b for b in bids if b.feasible]
        if not ok:
            why = "; ".join(f"{b.robot_id}: {b.reason}" for b in bids) or "no robots"
            winner, reason = None, f"unassigned — no feasible bidder ({why})"
        else:
            w = min(ok, key=lambda b: (b.reported, b.robot_id))   # tie -> lowest id
            winner = w.robot_id
            reason = f"lowest feasible reported bid {w.reported:.3f} among {len(ok)} feasible"
        return AuctionRecord(task.id, self.name, bids, winner, reason,
                             (time.perf_counter() - t0) * 1e3)


class NearestEligible:
    """Baseline: feasible robot closest (from its CURRENT location) to the pickup.
    Uses the same insertion heuristic for route placement, so only the winner rule differs."""
    name = "nearest_eligible"

    def allocate(self, wh, robots, task, tasks, cost):
        t0 = time.perf_counter()
        bids = _evaluate(wh, robots, task, tasks, cost, {})
        by_id = {r.id: r for r in robots}
        for b in bids:
            if b.feasible:
                b.reported = wh.distance(by_id[b.robot_id].location, task.pickup)
        ok = [b for b in bids if b.feasible]
        if not ok:
            why = "; ".join(f"{b.robot_id}: {b.reason}" for b in bids) or "no robots"
            winner, reason = None, f"unassigned — no feasible robot ({why})"
        else:
            w = min(ok, key=lambda b: (b.reported, b.robot_id))
            winner, reason = w.robot_id, f"nearest feasible robot (distance {w.reported:.3f})"
        return AuctionRecord(task.id, self.name, bids, winner, reason,
                             (time.perf_counter() - t0) * 1e3)


def commit(record: AuctionRecord, robots: Sequence[Robot]) -> None:
    """Apply the winning route. Infeasible winners cannot exist by construction."""
    if record.winner is None:
        return
    win = next(b for b in record.bids if b.robot_id == record.winner)
    assert win.feasible and win.insertion.best_stops is not None
    next(r for r in robots if r.id == record.winner).route = list(win.insertion.best_stops)
