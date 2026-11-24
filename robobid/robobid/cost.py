"""Modular cost components. Weights/units are our own assumptions."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, Sequence


@dataclass(frozen=True)
class RouteMetrics:
    distance: float
    travel_time: float
    service_time: float
    energy: float
    congestion: float = 0.0
    battery_strain: float = 0.0
    workload: float = 0.0


class CostComponent(Protocol):
    name: str
    def value(self, m: RouteMetrics) -> float: ...


class DistanceCost:
    name = "distance"
    def value(self, m): return m.distance


class TimeCost:
    """Travel time D/v plus service time. Ignores acceleration/turning/waiting."""
    name = "time"
    def value(self, m): return m.travel_time + m.service_time


class EnergyCost:
    name = "energy"
    def value(self, m): return m.energy


class CongestionCost:
    """Graph traffic approximation: sum of edge occupancy × traversal distance."""
    name = "congestion"
    def value(self, m): return m.congestion


class BatteryStrainCost:
    """Dimensionless reserve-pressure proxy; hard reserve feasibility remains separate."""
    name = "battery_strain"
    def value(self, m): return m.battery_strain


class WorkloadCost:
    """Service/handling time only; route distance is already represented by path cost."""
    name = "workload"
    def value(self, m): return m.workload


class CompositeCost:
    """C = sum_k w_k * component_k. Caller is responsible for unit consistency."""
    def __init__(self, terms: Sequence[tuple[float, CostComponent]]):
        self.terms = list(terms)

    def breakdown(self, m: RouteMetrics) -> dict[str, float]:
        return {c.name: w * c.value(m) for w, c in self.terms}

    def total(self, m: RouteMetrics) -> float:
        return sum(self.breakdown(m).values())


def distance_only() -> CompositeCost:
    return CompositeCost([(1.0, DistanceCost())])
