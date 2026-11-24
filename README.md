# RoboBid 🤖📦
**Backend-Authoritative Multi-Agent Task Allocation (MRTA) Simulator for Warehouse Autonomous Mobile Robots (AMRs)**

RoboBid simulates an automated warehouse environment where a fleet of autonomous mobile robots competes for dynamic pickup-and-delivery tasks using **Algorithmic Game Theory**, **Reverse Auction Mechanism Design**, and **Dynamic Graph-Based Path Planning**.

---

## 📑 Table of Contents
1. [Core Concept & Game Theory Foundations](#-core-concept--game-theory-foundations)
2. [Bidding Architecture & Mathematical Formulation](#-bidding-architecture--mathematical-formulation)
3. [Path Planning & Collision Avoidance](#-path-planning--collision-avoidance)
4. [Hard Feasibility Constraints](#-hard-feasibility-constraints)
5. [Weight Calibration & Industrial Grounding](#-weight-calibration--industrial-grounding)
6. [System Architecture](#-system-architecture)
7. [Getting Started (Run Locally)](#-getting-started-run-locally)
8. [Test Suite Verification](#-test-suite-verification)

---

## 🎯 Core Concept & Game Theory Foundations

Instead of relying on a centralized, computationally expensive scheduler ($NP$-hard Multiple Traveling Salesperson Problem), RoboBid decentralizes decision-making through **Market-Based Multi-Robot Task Allocation (MRTA)** and the **Contract Net Protocol (CNP)**.

### 1. Sequential Single-Item Reverse Auction
* **Reverse Auction (Procurement):** In a traditional auction (e.g., eBay), buyers bid upwards (highest price wins). In a reverse auction, service providers (robots) compete to fulfill a job — the **lowest feasible bid wins**.
* **Sequential Single-Item:** As dynamic order tasks arrive, each task is auctioned individually in real time, allowing robots to re-evaluate their marginal commitments dynamically.
* **Tie-Breaking Rule:** In the event of identical bids, ties are broken deterministically by robot identifier (`min(reported_bid, robot_id)`).

### 2. Marginal Cost Pricing & The "Free Ride" Synergy
A robot does not bid its total route cost; it bids its **Marginal Cost ($\Delta C$)** — the net extra cost incurred by inserting the new task's pickup ($P$) and delivery ($D$) into its existing route schedule:

$$\text{Bid} = C(\text{Candidate Route with Task}) - C(\text{Current Committed Route})$$

* **Economies of Scope ("Free Ride"):** If Robot A is already traveling from tile $0$ to $20$, and a new task requires pickup at $11$ and delivery at $19$, the extra detour distance is **$0$**. Robot A bids $\mathbf{0.0}$ and wins without diverting its physical trajectory.

### 3. Truthful Bidding vs. Strategic Manipulation (`Markup`)
RoboBid implements two strategic bidding policies:
1. **`Truthful` Policy ($b_i = m_i$):** The robot bids its exact, honest marginal cost.
2. **`Markup` Policy ($b_i = \alpha \cdot m_i + \beta$):** The robot strategically shades or inflates its bid to demand higher payoff or avoid workload.

> **Game Theory Insight (Nash Equilibrium & Incentive Compatibility):**  
> In competitive reverse auctions, an agent that attempts to inflate its bid ($b_i > m_i$) risks pricing itself out of the market. If Robot A's true marginal cost is $0$ but it bids $20$, a competing Robot B with true marginal cost of $9$ will win the task ($9 < 20$). In a cooperative fleet under social welfare maximization ($\min \sum C_i$), **truthful bidding is the Pareto-efficient Nash Equilibrium**.

### 4. Auction Efficiency vs. Naive Greedy Baselines (`NearestEligible`)
RoboBid benchmarks its auction engine against a standard nearest-neighbor heuristic (`NearestEligible`):
* **Greedy Nearest:** Dispatches whichever robot is physically closest to the pickup point.
* **Auction Mechanism:** Accounts for current heading, remaining capacity, battery reserve, aisle traffic, and future destinations.
* **Proof:** When Robot B is $1\text{ cell}$ away from pickup, but Robot A is $11\text{ cells}$ away yet *already en route* past the dropoff, the auction selects Robot A (saving $9\text{ cells}$ of total fleet travel).

---

## 📐 Bidding Architecture & Mathematical Formulation

### Composite Route Cost Model: $C(\text{route})$
Each candidate route is scored across six distinct operational dimensions:

$$C(\text{route}) = w_d \cdot D + w_t \cdot T + w_e \cdot E + w_c \cdot \text{Congestion} + w_b \cdot \text{Strain} + w_w \cdot W$$

$$\begin{aligned}
C(\text{route}) &= 1.00 \cdot \text{distance} \\
&+ 0.05 \cdot \left(\frac{\text{distance}}{\text{speed}} + \text{service\_time}\right) \\
&+ 0.10 \cdot (\text{distance} \cdot \text{energy\_per\_cell}) \\
&+ 0.75 \cdot \sum_{e \in \text{edges}} \text{traffic}(e) \\
&+ 2.00 \cdot \left(\frac{\text{route\_energy}}{\max(1.0, \text{battery} - \text{reserve})}\right) \\
&+ 0.05 \cdot (\text{service\_time} + 0.25 \cdot |\text{stops}|)
\end{aligned}$$

| Factor | Metric Name | Weight | Physical Unit | Operational Rationale |
|---|---|:---:|---|---|
| **Distance ($D$)** | `distance` | **$1.00$** | Grid cells / meters | Baseline traversal cost across the warehouse graph. |
| **Time ($T$)** | `time` | **$0.05$** | Seconds / time ticks | Travel time ($D / v$) plus stop handling time. |
| **Energy ($E$)** | `energy` | **$0.10$** | Energy units | Energy expenditure ($D \times e_d$). |
| **Congestion** | `congestion` | **$0.75$** | Planned edge overlap | Sum of planned route overlaps by other robots along edges. |
| **Battery Strain** | `battery_strain` | **$2.00$** | Dimensionless ratio | Exponential penalty as battery approaches safety reserve. |
| **Workload ($W$)** | `workload` | **$0.05$** | Handling effort | Operational commitment proxy ($0.25$ per stop). |

### Exhaustive Best-Insertion Heuristic
For a robot with an existing route of $L$ stops, a new task requires inserting one pickup stop ($P$) and one delivery stop ($D$). To strictly preserve precedence ($P$ visited before $D$), the insertion engine in `insertion.py` tests all valid permutation pairs:

$$N_{\text{evaluated}} = \sum_{i=0}^{L} (L + 1 - i) = \frac{(L + 1)(L + 2)}{2}$$

Every permutation is checked against feasibility constraints, and the lowest cost combination is returned as the robot's candidate bid.

---

## 🚦 Path Planning & Collision Avoidance

### 1. Warehouse Grid Graph
* The warehouse layout is mapped to a **NetworkX 4-neighbour weighted graph** ($G = (V, E)$).
* Obstacle rack blocks (`#`) are omitted from the graph entirely.
* Traversable aisle tiles (`.`), pickup stations (`P`), dropoff stations (`D`), and charging spots (`C`) form vertices with edge weights equal to unit cell size ($1.0$).

### 2. Cached Dijkstra Routing
* Shortest-path distances are calculated using Dijkstra's algorithm (`nx.single_source_dijkstra_path_length`).
* Results are cached per source node, eliminating redundant path computations during auction rounds.

### 3. Dynamic Obstacle Avoidance & Live Detours
In a multi-robot warehouse, robots cannot ignore other AMRs blocking corridors. In `warehouse.py`:
```python
def shortest_path(self, a: Node, b: Node, avoid: set[Node] | None = None) -> list[Node]:
    if avoid:
        blocked = set(avoid) - {a, b}
        if blocked:
            view = nx.subgraph_view(self.graph, filter_node=lambda n: n not in blocked)
            if nx.has_path(view, a, b):
                return nx.shortest_path(view, a, b, weight="weight")
    return nx.shortest_path(self.graph, a, b, weight="weight")
```
* **Dynamic Rerouting:** Moving robots pass the live positions of all other robots into `avoid`. If an AMR is stopped or idling in an aisle, the pathfinder dynamically detours through parallel corridors.
* **Cell-Contention & Head-On Swap Prevention:**
  1. Two robots cannot enter the same cell in the same tick (`claimed_next`).
  2. Head-on swaps ($R_1: A \to B$ while $R_2: B \to A$) are detected and resolved — one robot safely yields/waits while the other clears the corridor.
  3. If an aisle has no detour, the approaching robot yields (`robot_waiting`) until the lane is free.

---

## 🛑 Hard Feasibility Constraints

A robot's bid is immediately rejected (`feasible = False`) if any of the following physical rules are breached:
1. **Payload Capacity Constraint:** Cumulative onboard payload cannot exceed the robot's rated capacity ($8\text{ kg}$) at any segment of the candidate route.
2. **Battery Reserve Constraint:** Total required route energy must strictly satisfy:
   $$\text{Route Energy} \le \text{Current Battery} - \text{Reserve Limit}$$
   *(Default: $\text{Reserve} = 30\text{ units}$, representing $10\%$ of $300\text{ unit}$ capacity. Customizable per robot).*
3. **Precedence Constraint:** Delivery of task $T_k$ cannot be scheduled prior to its pickup.
4. **Reachability Constraint:** Destination must have a traversable path in the warehouse graph.

---

## 🔬 Weight Calibration & Industrial Grounding

While simulator parameters are normalized baselines, they map directly to three industrial engineering calibration methodologies:

1. **Economic Monetization (Cost of Ownership):**
   Convert every metric into currency ($/€):
   $$\text{Cost} = \left(\frac{\$}{\text{km wear}}\right) \cdot D + \left(\frac{\$}{\text{sec labor}}\right) \cdot T + \left(\frac{\$}{\text{kWh}}\right) \cdot E + \left(\frac{\$}{\text{cycle degradation}}\right) \cdot \text{Strain}$$
2. **Analytic Hierarchy Process (AHP):**
   Weights can be derived from pairwise comparison matrices evaluated for mathematical consistency:
   $$\text{Consistency Ratio } CR = \frac{CI}{RI} < 0.10$$
3. **Simulation-Based Hyperparameter Optimization:**
   Calibrate $[w_d, w_t, w_e, w_c, w_b, w_w]$ using Bayesian Optimization (e.g., Optuna) over historical order logs to minimize total makespan and maximize order throughput.

---

## 🏗️ System Architecture

```
[ Frontend: React 18 + Three.js / React Three Fiber ]
        |
        |  REST API & WebSocket (/ws/state)
        v
[ Backend: FastAPI Application (service.py) ]
   ├── Warehouse Graph & Dynamic Dijkstra (warehouse.py)
   ├── Marginal-Cost Reverse Auction Engine (auction.py)
   ├── Exhaustive Insertion Heuristic (insertion.py)
   ├── Route Feasibility & Cost Evaluator (routes.py, cost.py)
   └── Tick-by-Tick Simulation Stepper & Conflict Resolver
```

---

## 🚀 Getting Started (Run Locally)

### Prerequisites
* Python 3.10+
* Node.js 18+ and `npm`

### 1. Backend Setup
```bash
cd robobid
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m robobid.run
```
*Backend server runs at `http://localhost:8000` (API documentation available at `/docs`).*

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
*Interactive dashboard runs at `http://localhost:5173`.*

---

## 🧪 Test Suite Verification

Run the comprehensive pytest suite verifying graph connectivity, Dijkstra detour routing, precedence rules, battery reserve barriers, free-ride zero-marginal bids, and strategic markup manipulation:

```bash
PYTHONPATH=robobid robobid/.venv/bin/pytest robobid/tests
```

**Test Coverage Summary:**
* `test_racks_not_traversable_and_paths_avoid_them`
* `test_shortest_path_dynamic_avoid_occupied_nodes` *(Verifies dynamic routing around blocked robots)*
* `test_unreachable_is_inf_and_cache_used`
* `test_insertion_position_count`
* `test_marginal_bid_hand_computed_and_precedence_in_all_candidates` *(Verifies free-ride $0$ marginal cost)*
* `test_capacity_blocks_interleaving`
* `test_battery_reserve_makes_robot_infeasible_and_it_cannot_win`
* `test_capability_filter`
* `test_marginal_cost_differs_from_nearest` *(Proves auction beats greedy nearest-neighbor)*
* `test_markup_policy_changes_winner_on_reported_bid_but_keeps_true_cost` *(Verifies strategic bidding)*
* `test_deterministic_tie_break_lowest_id`
* `test_composite_cost_weights_and_breakdown`

---

## 📜 License
Academic & Educational Project — Developed for Game Theory & Multi-Agent Robotics System Design.
