"""Fixed warehouse map -> weighted graph with cached shortest-path distances."""
from __future__ import annotations

import math
import networkx as nx

Node = tuple[int, int]
# '#' = rack/blocked (never a node). Everything else is traversable.
KINDS = {".": "aisle", "P": "pickup", "D": "dropoff", "C": "charger", "S": "spawn"}


class Warehouse:
    def __init__(self, layout: list[str], cell_size: float = 1.0):
        if not layout or len({len(r) for r in layout}) != 1:
            raise ValueError("layout must be a non-empty rectangle")
        self.layout, self.cell_size = layout, cell_size
        self.height, self.width = len(layout), len(layout[0])
        self.graph = nx.Graph()
        for y, row in enumerate(layout):
            for x, ch in enumerate(row):
                if ch == "#":
                    continue
                if ch not in KINDS:
                    raise ValueError(f"unknown cell {ch!r} at {(x, y)}")
                self.graph.add_node((x, y), kind=KINDS[ch])
        for x, y in list(self.graph.nodes):
            for dx, dy in ((1, 0), (0, 1)):
                if (x + dx, y + dy) in self.graph:
                    self.graph.add_edge((x, y), (x + dx, y + dy), weight=cell_size)
        if self.graph.number_of_nodes() == 0:
            raise ValueError("no traversable cells")
        self._cache: dict[Node, dict[Node, float]] = {}
        self.cache_hits = 0
        self.cache_misses = 0

    def is_traversable(self, n: Node) -> bool:
        return n in self.graph

    def nodes_of_kind(self, kind: str) -> list[Node]:
        return sorted(n for n, k in self.graph.nodes(data="kind") if k == kind)

    def distance(self, a: Node, b: Node) -> float:
        """Shortest-path distance; math.inf if unreachable. Cached per source."""
        for n in (a, b):
            if n not in self.graph:
                raise ValueError(f"{n} is not a traversable location")
        if a == b:
            return 0.0
        if a in self._cache:
            self.cache_hits += 1
        else:
            self.cache_misses += 1
            self._cache[a] = nx.single_source_dijkstra_path_length(self.graph, a, weight="weight")
        return self._cache[a].get(b, math.inf)

    def shortest_path(self, a: Node, b: Node, avoid: set[Node] | None = None) -> list[Node]:
        """Shortest path from a to b. If avoid is specified, routes around those occupied nodes if a path exists."""
        for n in (a, b):
            if n not in self.graph:
                raise ValueError(f"{n} is not a traversable location")
        if a == b:
            return [a]
        if self.distance(a, b) == math.inf:
            raise ValueError(f"{b} unreachable from {a}")
        if avoid:
            blocked = set(avoid) - {a, b}
            if blocked:
                view = nx.subgraph_view(self.graph, filter_node=lambda n: n not in blocked)
                if nx.has_path(view, a, b):
                    return nx.shortest_path(view, a, b, weight="weight")
        return nx.shortest_path(self.graph, a, b, weight="weight")
