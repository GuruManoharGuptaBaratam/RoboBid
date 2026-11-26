import pytest
from robobid.service import (
    S,
    RobotIn,
    RobotUpdateIn,
    TaskIn,
    add_robot,
    add_task,
    delete_robot,
    delete_task,
    pause,
    resume,
    start,
    update_robot,
)


@pytest.fixture(autouse=True)
def reset_service_state():
    S.reset()
    yield
    S.reset()


def test_simulation_pause_resume():
    pause()
    assert S.running is False
    resume()
    assert S.running is True
    pause()
    assert S.running is False
    start()
    assert S.running is True


def test_add_and_delete_robot():
    add_robot(RobotIn(x=1, y=1, battery_pct=90))
    assert len(S.robots) == 1
    assert S.robots[0].id == "R1"

    # Delete robot
    delete_robot("R1")
    assert len(S.robots) == 0


def test_modify_robot_battery():
    add_robot(RobotIn(x=1, y=1, battery_pct=40))
    assert pytest.approx(S.robots[0].battery) == 120.0

    # Recharge
    update_robot("R1", RobotUpdateIn(recharge=True))
    assert S.robots[0].battery == 300.0

    # Set specific percent
    update_robot("R1", RobotUpdateIn(battery_pct=25))
    assert pytest.approx(S.robots[0].battery) == 75.0


def test_add_and_delete_task_updates_robot_route():
    add_robot(RobotIn(x=1, y=1, battery_pct=100))
    add_task(TaskIn(px=1, py=2, dx=1, dy=3, payload=2))
    assert "T001" in S.tasks
    assert len(S.robots[0].route) == 2  # pickup and delivery

    # Delete task
    delete_task("T001")
    assert "T001" not in S.tasks
    assert len(S.robots[0].route) == 0


def test_delete_robot_reallocates_task_to_remaining_robot():
    add_robot(RobotIn(x=1, y=1, battery_pct=100))
    add_robot(RobotIn(x=1, y=2, battery_pct=100))
    add_task(TaskIn(px=1, py=3, dx=1, dy=4, payload=2))

    assigned_bot = next(r for r in S.robots if r.route)
    remaining_bot = next(r for r in S.robots if not r.route)

    # Remove the assigned robot
    delete_robot(assigned_bot.id)
    assert len(S.robots) == 1
    assert S.robots[0].id == remaining_bot.id

    # The task should be re-allocated to the remaining robot
    assert len(remaining_bot.route) == 2
