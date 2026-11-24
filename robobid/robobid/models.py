from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from .warehouse import Node


@dataclass(frozen=True)
class Task:
    id: str
    pickup: Node
    delivery: Node
    created_at: float = 0.0
    payload: int = 1
    priority: int = 0
    service_time: float = 0.0           # applied at each of pickup and delivery
    required: frozenset[str] = frozenset()


@dataclass(frozen=True)
class Stop:
    kind: Literal["pickup", "delivery"]
    task_id: str


@dataclass
class Robot:
    id: str
    location: Node
    battery: float = 100.0              # energy units (our model)
    reserve: float = 10.0
    capacity: int = 1
    speed: float = 1.0                  # cells per time unit
    energy_per_distance: float = 1.0    # e_d: simulation parameter
    capabilities: frozenset[str] = frozenset()
    route: list[Stop] = field(default_factory=list)
    onboard: set[str] = field(default_factory=set)   # picked up, not yet delivered
