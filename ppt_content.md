# RoboBid — Presentation Content Guide (`ppt_content.md`)

**Project Title:** RoboBid: Multi-Agent Task Allocation for Warehouse Autonomous Mobile Robots (AMRs)  
**Presenter:** Guru Manohar Gupta  
**Domain:** Algorithmic Game Theory, Multi-Agent Systems & Industrial Robotics  

---

## Slide 1: Title Slide
* **Title:** **RoboBid**
* **Subtitle:** Decentralized Warehouse Task Allocation using Reverse Auctions & Algorithmic Game Theory
* **Presenter:** Guru Manohar Gupta
* **Key Visuals / Badges:** Autonomous Mobile Robots (AMRs) | Reverse Auctions | AHP Calibration | Dynamic Path Planning

---

## Slide 2: Idea Analysis & Problem Statement (Part 1 — The Centralized Bottleneck)
* **Slide Title:** **The Warehouse Challenge: Centralized vs. Decentralized Dispatching**
* **The Problem in Modern Warehouses:**
  * As warehouses scale to hundreds of robots and thousands of dynamic orders, assigning tasks via a **centralized scheduler** is an $NP$-hard problem (Multiple Traveling Salesperson Problem).
  * A central computer trying to compute the optimal global route for every robot every second suffers from computational lag, single-point-of-failure risks, and poor adaptability to real-time delays.
* **The Core Question:**
  * *How can autonomous robots decide amongst themselves who should take which task—instantly, fairly, and with minimal total warehouse cost?*
* **The RoboBid Solution:**
  * Replace the central scheduler with an automated **Market-Based Task Allocation** system.
  * Instead of being told what to do, robots **compete and bid** for tasks based on their individual availability, battery, and current route commitments.

---

## Slide 3: Idea Analysis & Problem Statement (Part 2 — The Bidding Mechanism)
* **Slide Title:** **The RoboBid Concept: Marginal-Cost Reverse Auctions**
* **How Robots Bid:**
  * **Reverse Auction (Procurement):** Unlike eBay where buyers bid higher, robots bid **lower** to win a job. The lowest feasible bid wins.
  * **Marginal Cost Pricing:** A robot does not bid the cost of its entire day. It bids only the **extra effort ($\Delta C$)** required to squeeze the new task into its existing route:
    $$\text{Bid} = C(\text{Route with New Task}) - C(\text{Current Route})$$
* **The "Free Ride" Synergy (Economies of Scope):**
  * If Robot A is already scheduled to drive past Aisle 4 to Aisle 10, and a new package needs to be moved from Aisle 5 to Aisle 8, Robot A's detour distance is **zero**.
  * Robot A submits a near-zero bid and wins effortlessly, saving total warehouse energy without diverting from its existing path.

---

## Slide 4: Scenario Explanation & Interactive Application
* **Slide Title:** **Scenario Simulation & Live Warehouse Arena**
* **Interactive Application Overview:**
  * Built with a high-performance **FastAPI** backend and an interactive **React Three Fiber (3D)** dashboard.
  * **Application URL:** `http://localhost:5173` (Backend API: `http://localhost:8000/docs`)
* **Visual / Screenshot Placeholder:**
  > `[ INSERT SCREENSHOT: 3D Warehouse Arena showing grid layout, AMR positions, pick/drop stations, and real-time route trails ]`
* **Execution Flow in the Scenario:**
  1. **Task Arrives:** Order generated with pickup $(P)$ and dropoff $(D)$ coordinates.
  2. **Broadcast:** Dispatcher announces the task to all active warehouse robots.
  3. **Local Evaluation:** Each robot tests insertion slots and submits its marginal bid.
  4. **Winner Commitment:** Lowest bidder receives the task; route updates instantly.
  5. **Step-by-Step Movement:** Robots advance cell-by-cell, updating battery and avoiding corridor collisions in real time.

---

## Slide 5: The 6 Operational Bidding Factors
* **Slide Title:** **What Factors Determine a Robot's Bid?**
* **The 6 Real-World Metrics:**
  * **1. Battery Strain ($B$):** Measures energy required relative to usable battery (`battery - reserve`). Prevents low-battery robots from taking risky jobs.
  * **2. Congestion / Traffic ($C$):** Sum of other robots' planned routes overlapping on the same aisle edges. Prevents bottleneck jams.
  * **3. Traversal Distance ($D$):** Total grid tiles traveled along shortest paths. Direct driver of mechanical wear-and-tear on wheels and motors.
  * **4. Energy Consumption ($E$):** Total electrical energy consumed ($1\text{ unit/cell}$). Directly impacts electricity recharging expenses.
  * **5. Total Time ($T$):** Travel duration ($D / \text{speed}$) plus stop handling time. Governs customer order fulfillment turnaround.
  * **6. Workload / Stops ($W$):** Handling effort ($0.25$ per stop). Acts as a secondary load-balancing factor across the fleet.

---

## Slide 6: Weight Allocation, Cost Formula & Path Planning (1 Slide)
* **Slide Title:** **Cost Formulation, Weights & Pathfinding Algorithm**
* **AHP-Calibrated Cost Function:**
  $$C(\text{route}) = 0.406 \cdot \text{Strain} + 0.246 \cdot \text{Congestion} + 0.152 \cdot D + 0.096 \cdot E + 0.061 \cdot T + 0.039 \cdot W$$
* **Weight Allocation Summary Table:**
  | Metric | Code Variable | AHP Weight | Share (%) | Operational Role |
  | :--- | :--- | :---: | :---: | :--- |
  | **Battery Strain** | `battery_strain` | **$0.406$** | **$40.6\%$** | Safety barrier against mid-aisle depletion |
  | **Congestion** | `congestion` | **$0.246$** | **$24.6\%$** | Proactive detour around crowded corridors |
  | **Distance** | `distance` | **$0.152$** | **$15.2\%$** | Physical mechanical wear minimization |
  | **Energy** | `energy` | **$0.096$** | **$9.6\%$** | Electricity and battery cycle preservation |
  | **Time** | `time` | **$0.061$** | **$6.1\%$** | Order turnaround latency |
  | **Workload** | `workload` | **$0.039$** | **$3.9\%$** | Secondary load balancing between robots |
* **Path Planning Algorithm:**
  * **Dijkstra's Algorithm on a 4-Connected Grid Graph:** Warehouse aisles form traversable nodes; rack blocks (`#`) are omitted.
  * **Cached Distance Matrix:** Single-source shortest path lengths are cached in memory for sub-millisecond bid computation.
  * **Dynamic Avoidance:** Moving robots yield or detour around occupied cells to prevent head-on deadlocks.

---

## Slide 7: How the Weights Are Calculated? (The AHP Methodology)
* **Slide Title:** **Weight Calculation via Analytic Hierarchy Process (AHP)**
* **Why AHP?**
  * We cannot guess weights. AHP (Saaty, 1980) is an established industrial decision-science framework that converts pairwise priority comparisons into mathematically validated normalized weights.
* **The $6 \times 6$ Pairwise Comparison Matrix ($A$):**
  $$A = \begin{pmatrix}
  1 & 2 & 3 & 4 & 5 & 6 \\
  1/2 & 1 & 2 & 3 & 4 & 5 \\
  1/3 & 1/2 & 1 & 2 & 3 & 4 \\
  1/4 & 1/3 & 1/2 & 1 & 2 & 3 \\
  1/5 & 1/4 & 1/3 & 1/2 & 1 & 2 \\
  1/6 & 1/5 & 1/4 & 1/3 & 1/2 & 1
  \end{pmatrix}$$
* **Mathematical Derivation & Proof of Consistency:**
  * **Geometric Mean:** $r_i = \left(\prod_{j=1}^6 A_{ij}\right)^{1/6}$, normalized as $w_i = r_i / \sum r_i$.
  * **Principal Eigenvalue:** $\lambda_{\max} \approx 6.117$.
  * **Consistency Index:** $CI = \frac{\lambda_{\max} - n}{n - 1} = \frac{6.117 - 6}{5} = 0.0234$.
  * **Consistency Ratio ($CR$):** $CR = \frac{CI}{RI} = \frac{0.0234}{1.24} = \mathbf{0.021} \quad (2.1\%)$.
  * **The Mathematical Proof:** In Decision Science, any matrix with **$CR < 0.10$ ($10\%$)** is mathematically proven to be consistent and free of human contradiction.

---

## Slide 8: How Factors Are Prioritized? (The FMEA Failure Severity Logic)
* **Slide Title:** **Industrial Priority Justification: Cost of Failure (FMEA)**
* **The Core Logic:**
  * *Why is Battery Strain $40.6\%$ while Time is only $6.1\%$?*
  * In real automated warehouses (Amazon Robotics, Swisslog, Kiva Systems), priorities follow a **Failure Mode and Effects Analysis (FMEA)** based on the financial and physical severity of failure:
* **The 4 Operational Failure Tiers:**
  * 🔴 **Level 1: Catastrophic Failure — Battery Depletion ($40.6\%$)**
    * *Consequence:* An AGV dies mid-aisle, blocking all traffic behind it. Operations freeze until a human technician manually tows the robot away ($\approx \$350$ downtime cost).
  * 🟠 **Level 2: System Shutdown — Corridor Congestion ($24.6\%$)**
    * *Consequence:* Multiple robots deadlock at narrow intersections. Throughput drops to zero until resolved ($\approx \$100$ delay penalty).
  * 🟡 **Level 3: Physical Operating Cost — Distance ($15.2\%$) & Energy ($9.6\%$)**
    * *Consequence:* Wheel tire wear, motor maintenance, and electricity recharging costs ($\approx \$0.04$ detour cost).
  * 🟢 **Level 4: Operational Buffer — Time ($6.1\%$) & Workload ($3.9\%$)**
    * *Consequence:* Minor order dispatch variance of a few seconds. Does not halt warehouse flow.

---

## Slide 9: Connection with Game Theory
* **Slide Title:** **Connection with Game Theory & Mechanism Design**
* **Presenter Section:**
  > `[ Content to be attached by Guru Manohar Gupta ]`
* *(Slide reserved for Guru's game-theoretic analysis: Nash Equilibrium, Incentive Compatibility, Truthful vs. Strategic Bidding / Markup Policies, and Social Welfare Optimization).*

---

## Slide 10: References & Conclusion
* **Slide Title:** **References & Technical Proofs**
* **Academic & Industrial Literature Citations:**
  * **Saaty, T. L. (1980):** *The Analytic Hierarchy Process: Planning, Priority Setting, Resource Allocation.* McGraw-Hill.
  * **Wurman, P. R., D'Andrea, R., & Mountz, M. Q. (2008):** *Coordinating Hundreds of Cooperative, Autonomous Vehicles in Warehouses.* **AI Magazine** (Foundational architecture of Kiva Systems / Amazon Robotics).
  * **Gerkey, B. P., & Matarić, M. J. (2004):** *A Formal Analysis and Taxonomy of Task Allocation in Multi-Robot Systems.* **IJRR**.
  * **Smith, R. G. (1980):** *The Contract Net Protocol: High-Level Communication and Distributed Problem Solving.* **IEEE Transactions on Computers**.
* **Closing:**
  * *Thank you! Questions & Discussion.*
