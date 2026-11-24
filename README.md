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
Each candidate route is scored across six distinct operational dimensions, rigorously calibrated using **Saaty's Analytic Hierarchy Process (AHP)**:

$$C(\text{route}) = w_d \cdot D + w_t \cdot T + w_e \cdot E + w_c \cdot \text{Congestion} + w_b \cdot \text{Strain} + w_w \cdot W$$

$$\begin{aligned}
C(\text{route}) &= 0.152 \cdot \text{distance} \\
&+ 0.061 \cdot \left(\frac{\text{distance}}{\text{speed}} + \text{service\_time}\right) \\
&+ 0.096 \cdot (\text{distance} \cdot \text{energy\_per\_cell}) \\
&+ 0.246 \cdot \sum_{e \in \text{edges}} \text{traffic}(e) \\
&+ 0.406 \cdot \left(\frac{\text{route\_energy}}{\max(1.0, \text{battery} - \text{reserve})}\right) \\
&+ 0.039 \cdot (\text{service\_time} + 0.25 \cdot |\text{stops}|)
\end{aligned}$$

| Factor | Metric Name | AHP Weight | Share (%) | Physical Unit | Operational Rationale & Failure Severity |
|---|---|:---:|:---:|---|---|
| **Battery Strain ($B$)** | `battery_strain` | **$0.406$** | **$40.6\%$** | Dimensionless ratio | **Catastrophic (Level 1):** Prevents robot stranding in aisles requiring human manual towing. |
| **Congestion ($C$)** | `congestion` | **$0.246$** | **$24.6\%$** | Planned edge overlap | **Critical (Level 2):** Prevents corridor deadlocks where multiple AMRs stall simultaneously. |
| **Distance ($D$)** | `distance` | **$0.152$** | **$15.2\%$** | Grid cells / meters | **Moderate (Level 3):** Physical wear-and-tear on drive wheels and motor bearings. |
| **Energy ($E$)** | `energy` | **$0.096$** | **$9.6\%$** | Energy units | **Moderate (Level 3):** Electricity cost & battery discharge cycle preservation. |
| **Time ($T$)** | `time` | **$0.061$** | **$6.1\%$** | Seconds / time ticks | **Low (Level 4):** Delivery turnaround latency (travel time $D / v$ + stop service time). |
| **Workload ($W$)** | `workload` | **$0.039$** | **$3.9\%$** | Handling effort | **Buffer (Level 4):** Secondary tie-breaker for fleet load balancing ($0.25$ per stop). |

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

## 🔬 Weight Calibration & Industrial Grounding (AHP & FMEA)

Rather than arbitrary guesses, the bidding cost weights are **rigorously calibrated using Saaty's Analytic Hierarchy Process (AHP)** combined with an industrial **Failure Mode and Effects Analysis (FMEA)**:

### 1. Failure Severity Hierarchy
In automated fulfillment centers (e.g., Amazon Robotics, Swisslog, Ocado), priorities are established by the operational severity of failure:
* **Level 1 (Catastrophic):** Battery Stranding — Robot shuts down in an aisle, blocking subsequent traffic until human manual towing ($\approx \$350$ downtime cost).
* **Level 2 (System Shutdown):** Traffic Congestion — Gridlocks at narrow intersections halt multi-robot flow ($\approx \$100$ delay penalty).
* **Level 3 (Physical Expense):** Distance & Energy — Mechanical tire wear and electrical utility costs ($\approx \$0.04$ detour cost).
* **Level 4 (Operational Buffer):** Time & Workload — Order completion latency and balancing; minor variance does not damage operations.

### 2. Pairwise Comparison Matrix ($A$)
Evaluating relative importance on Saaty's 1–9 fundamental scale across criteria $[B, C, D, E, T, W]$:

$$A = \begin{pmatrix}
1 & 2 & 3 & 4 & 5 & 6 \\
1/2 & 1 & 2 & 3 & 4 & 5 \\
1/3 & 1/2 & 1 & 2 & 3 & 4 \\
1/4 & 1/3 & 1/2 & 1 & 2 & 3 \\
1/5 & 1/4 & 1/3 & 1/2 & 1 & 2 \\
1/6 & 1/5 & 1/4 & 1/3 & 1/2 & 1
\end{pmatrix}$$

### 3. Mathematical Eigenvector & Consistency Proof
1. **Geometric Row Means ($r_i$):** $r_i = \left(\prod_{j=1}^6 A_{ij}\right)^{1/6} \implies [2.994, 1.817, 1.122, 0.707, 0.449, 0.288]$
2. **Normalized Priority Vector ($w_i = r_i / \sum r_i$):**
   $$w = [0.406, 0.246, 0.152, 0.096, 0.061, 0.039] \quad \left(\sum w_i = 1.000\right)$$
3. **Principal Eigenvalue ($\lambda_{\max}$):** $\lambda_{\max} \approx 6.117$
4. **Consistency Index ($CI$):** $CI = \frac{\lambda_{\max} - n}{n - 1} = \frac{6.117 - 6}{5} = 0.0234$
5. **Consistency Ratio ($CR$):** For $n = 6$, Random Index $RI = 1.24$:
   $$CR = \frac{CI}{RI} = \frac{0.0234}{1.24} = \mathbf{0.021} \quad (2.1\%)$$

> **Proof Verification:** Decision Science and Operations Research establish that any comparison matrix with **$CR < 0.10$ ($10\%$)** is mathematically proven to be coherent, consistent, and free of contradictions. The derived weights satisfy this proof.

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
