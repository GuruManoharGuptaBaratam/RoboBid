import math
import pytest

from robobid.auction import MarginalCostAuction, Markup, NearestEligible, commit
from robobid.cost import CompositeCost, DistanceCost, EnergyCost, distance_only
from robobid.insertion import best_insertion
from robobid.models import Robot, Stop, Task
from robobid.warehouse import Warehouse

LINE = Warehouse(["." * 21])   # 1-D aisle, x = 0..20


def T(i, p, d, **kw):
    return Task(i, (p, 0), (d, 0), **kw)


def R(i, x, **kw):
    kw.setdefault("capacity", 2)
    return Robot(i, (x, 0), **kw)


# ---- map -------------------------------------------------------------------
def test_racks_not_traversable_and_paths_avoid_them():
    wh = Warehouse(["...", ".#.", "..."])
    assert not wh.is_traversable((1, 1))
    assert (1, 1) not in wh.shortest_path((0, 1), (2, 1))
    assert wh.distance((0, 1), (2, 1)) == 4          # must go around the rack
    with pytest.raises(ValueError):
        wh.distance((1, 1), (0, 0))


def test_shortest_path_dynamic_avoid_occupied_nodes():
    # 3x3 open grid: direct path from (0, 1) to (2, 1) would normally be [(0, 1), (1, 1), (2, 1)]
    wh = Warehouse(["...", "...", "..."])
    direct = wh.shortest_path((0, 1), (2, 1))
    assert direct == [(0, 1), (1, 1), (2, 1)]
    
    # If another robot is sitting at (1, 1), Dijkstra dynamically detours around it
    detoured = wh.shortest_path((0, 1), (2, 1), avoid={(1, 1)})
    assert (1, 1) not in detoured
    assert detoured[0] == (0, 1) and detoured[-1] == (2, 1)
    assert len(detoured) == 5  # detoured through (0, 0) or (0, 2)



def test_unreachable_is_inf_and_cache_used():
    wh = Warehouse([".#.", ".#."])
    assert math.isinf(wh.distance((0, 0), (2, 0)))
    wh.distance((0, 0), (0, 1)); wh.distance((0, 0), (0, 1))
    assert wh.cache_hits >= 1


def test_bad_layout_rejected():
    with pytest.raises(ValueError):
        Warehouse(["..", "."])
    with pytest.raises(ValueError):
        Warehouse(["?."])


# ---- insertion / bids ------------------------------------------------------
def test_insertion_position_count():
    t = {"A": T("A", 1, 2), "B": T("B", 3, 4), "N": T("N", 5, 6)}
    r = R("r", 0)
    assert best_insertion(LINE, r, t["N"], t, distance_only()).n_evaluated == 1
    r.route = [Stop("pickup", "A"), Stop("delivery", "A")]
    res = best_insertion(LINE, r, t["N"], t, distance_only())
    assert res.n_evaluated == 6                      # (L+1)(L+2)/2 with L=2


def test_marginal_bid_hand_computed_and_precedence_in_all_candidates():
    a, b = T("A", 3, 5), T("B", 4, 5)
    tasks = {"A": a}
    r = R("r", 0)
    r.route = [Stop("pickup", "A"), Stop("delivery", "A")]       # cost 5
    res = best_insertion(LINE, r, b, tasks, distance_only())
    assert res.base_cost == 5 and res.best_cost == 5 and res.marginal == 0   # free ride
    for c in res.candidates:
        if c.feasible:
            seen = set()
            for s in c.stops:
                if s.kind == "pickup":
                    seen.add(s.task_id)
                else:
                    assert s.task_id in seen


def test_capacity_blocks_interleaving():
    a, b = T("A", 3, 5), T("B", 4, 5)
    r = R("r", 0, capacity=1)
    r.route = [Stop("pickup", "A"), Stop("delivery", "A")]
    res = best_insertion(LINE, r, b, {"A": a}, distance_only())
    best = res.best_stops
    assert best == (Stop("pickup", "A"), Stop("delivery", "A"), Stop("pickup", "B"), Stop("delivery", "B"))
    assert any(not c.feasible and "capacity" in c.reason for c in res.candidates)


def test_battery_reserve_makes_robot_infeasible_and_it_cannot_win():
    task = T("N", 10, 15)
    poor = R("poor", 10, battery=12, reserve=10)     # usable 2, needs 5
    ok = R("ok", 19)                                 # farther but feasible
    rec = MarginalCostAuction().allocate(LINE, [poor, ok], task, {"N": task}, distance_only())
    bids = {b.robot_id: b for b in rec.bids}
    assert not bids["poor"].feasible and "battery" in bids["poor"].reason
    assert rec.winner == "ok"


def test_no_feasible_robot_is_unassigned_with_reason():
    task = T("N", 10, 15)
    rec = MarginalCostAuction().allocate(LINE, [R("a", 0, battery=5, reserve=1)], task,
                                         {"N": task}, distance_only())
    assert rec.winner is None and "unassigned" in rec.reason
    commit(rec, [])                                  # no-op, must not raise


def test_capability_filter():
    task = T("N", 1, 2, required=frozenset({"cold"}))
    rec = MarginalCostAuction().allocate(LINE, [R("a", 0)], task, {"N": task}, distance_only())
    assert rec.winner is None and "capability" in rec.bids[0].reason


# ---- mechanisms ------------------------------------------------------------
def _scenario():
    t1 = T("T1", 10, 20)
    a, b = R("A", 0), R("B", 12)
    a.route = [Stop("pickup", "T1"), Stop("delivery", "T1")]
    return [a, b], {"T1": t1}, T("N", 11, 19)


def test_marginal_cost_differs_from_nearest():
    robots, tasks, new = _scenario()
    auc = MarginalCostAuction().allocate(LINE, robots, new, tasks, distance_only())
    near = NearestEligible().allocate(LINE, robots, new, tasks, distance_only())
    bids = {b.robot_id: b.true_marginal for b in auc.bids}
    assert bids == {"A": 0, "B": 9}
    assert auc.winner == "A" and near.winner == "B"


def test_commit_updates_winner_route_only():
    robots, tasks, new = _scenario()
    rec = MarginalCostAuction().allocate(LINE, robots, new, tasks, distance_only())
    commit(rec, robots)
    assert len(robots[0].route) == 4 and robots[1].route == []


def test_markup_policy_changes_winner_on_reported_bid_but_keeps_true_cost():
    robots, tasks, new = _scenario()
    rec = MarginalCostAuction({"A": Markup(1.0, 20.0)}).allocate(LINE, robots, new, tasks, distance_only())
    a = next(b for b in rec.bids if b.robot_id == "A")
    assert a.true_marginal == 0 and a.reported == 20 and rec.winner == "B"


def test_composite_cost_weights_and_breakdown():
    cost = CompositeCost([(1.0, DistanceCost()), (0.5, EnergyCost())])
    r = R("r", 0, energy_per_distance=2.0)
    task = T("N", 3, 5)
    res = best_insertion(LINE, r, task, {}, cost)
    assert res.best_breakdown == {"distance": 5.0, "energy": 0.5 * 10.0}
    assert res.marginal == 10.0


def test_deterministic_tie_break_lowest_id():
    task = T("N", 5, 6)
    rec = MarginalCostAuction().allocate(LINE, [R("b", 5), R("a", 5)], task, {"N": task}, distance_only())
    assert rec.winner == "a"


def test_marginal_breakdown_is_difference_from_existing_route():
    from robobid.cost import CompositeCost, DistanceCost, EnergyCost
    a = T("A", 2, 4)
    b = T("B", 8, 10)
    r = R("r", 0, battery=100, reserve=5)
    r.route = [Stop("pickup", "A"), Stop("delivery", "A")]
    res = best_insertion(LINE, r, b, {"A": a}, CompositeCost([(1, DistanceCost()), (0.1, EnergyCost())]))
    assert res.feasible
    assert res.best_breakdown["distance"] == 6.0
    assert res.best_breakdown["energy"] == pytest.approx(0.6)
    assert sum(res.best_breakdown.values()) == pytest.approx(res.marginal)
