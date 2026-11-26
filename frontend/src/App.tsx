
import { useEffect, useState } from 'react';
import Arena from './Arena';

const TABS = [
  'Warehouse Arena',
  'Auction Inspector',
  'Game Theory Lab',
  'Experiments & Insights',
];

async function api(path: string, body?: any) {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  const j = await r.json();

  if (!r.ok) {
    throw Error(j.detail || 'Request failed');
  }

  return j;
}

export default function App() {
  const [liveState, setLiveState] = useState<any>(null);
  const [tab, setTab] = useState(0);
  const [mode, setMode] = useState('none');
  const [first, setFirst] = useState<any>(null);
  const [selected, setSelected] = useState<any>(null);

  const [battery, setBattery] = useState(100);
  const [payload, setPayload] = useState(1);
  const [error, setError] = useState('');

  // Simulation speed
  const [simSpeed, setSimSpeed] = useState(1);

  // Replay history
  const [history, setHistory] = useState<any[]>([]);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayLimit, setReplayLimit] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);

  // Store incoming simulation states for replay
  const receiveState = (next: any) => {
    setLiveState(next);

    setHistory((prev) => {
      const last = prev[prev.length - 1];

      const signature = (s: any) =>
        JSON.stringify({
          robots: s.robots?.map((r: any) => [
            r.id,
            r.x,
            r.y,
            r.status,
            r.battery_pct,
            r.payload,
            r.workload,
          ]),
          tasks: s.tasks?.map((t: any) => [
            t.id,
            t.status,
            t.robot,
          ]),
          events: s.events?.[s.events.length - 1]?.seq,
        });

      if (last && signature(last) === signature(next)) {
        return prev;
      }

      return [
        ...prev,
        JSON.parse(JSON.stringify(next)),
      ].slice(-500);
    });
  };

  // Display either live state or selected replay snapshot
  const state =
    replayIndex === null
      ? liveState
      : history[replayIndex] ?? liveState;

  const refresh = () =>
    api('/api/state')
      .then(receiveState)
      .catch((e) => setError(e.message));

  // Initial state, polling and WebSocket connection
  useEffect(() => {
    api('/api/state')
      .then(receiveState)
      .catch((e) => setError(e.message));

    const id = setInterval(refresh, 1500);

    let ws: WebSocket | undefined;

    try {
      ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/state`
      );

      ws.onmessage = (m) => {
        receiveState(JSON.parse(m.data));
      };
    } catch {
      // Polling remains available if WebSocket connection fails.
    }

    return () => {
      clearInterval(id);
      ws?.close();
    };
  }, []);

  // Automatic simulation stepping
  useEffect(() => {
    if (!liveState?.running || replayIndex !== null) {
      return;
    }

    const id = setInterval(() => {
      api('/api/simulation/step', {})
        .then(receiveState)
        .catch((e: any) => setError(e.message));
    }, 850 / simSpeed);

    return () => clearInterval(id);
  }, [liveState?.running, simSpeed, replayIndex]);

  // Replay playback
  useEffect(() => {
    if (
      !replayPlaying ||
      replayIndex === null ||
      replayIndex >= replayLimit
    ) {
      return;
    }

    const id = setInterval(() => {
      setReplayIndex((current) => {
        if (current === null) return null;

        if (current >= replayLimit) {
          setReplayPlaying(false);
          return current;
        }

        return current + 1;
      });
    }, Math.max(120, 850 / simSpeed));

    return () => clearInterval(id);
  }, [replayPlaying, replayIndex, replayLimit, simSpeed]);

  // Stop replay at its selected endpoint
  useEffect(() => {
    if (
      replayIndex !== null &&
      replayIndex >= replayLimit
    ) {
      setReplayPlaying(false);
    }
  }, [replayIndex, replayLimit]);

  // Common API action handler
  const act = async (fn: () => Promise<any>) => {
    setError('');

    try {
      receiveState(await fn());
    } catch (e: any) {
      setError(e.message);
    }
  };

  // Warehouse interaction
  const cell = (x: number, y: number) => {
    if (mode === 'robot') {
      act(() =>
        api('/api/robots', {
          battery_pct: battery,
          x,
          y,
        })
      );

      setMode('none');
    } else if (mode === 'task') {
      if (!first) {
        setFirst([x, y]);
      } else {
        act(() =>
          api('/api/tasks', {
            px: first[0],
            py: first[1],
            dx: x,
            dy: y,
            payload,
          })
        );

        setFirst(null);
        setMode('none');
      }
    }
  };

  // Replay controls
  const startReplay = () => {
    if (history.length === 0) return;

    setReplayLimit(history.length - 1);
    setReplayIndex(0);
    setReplayPlaying(true);
  };

  const restartReplay = () => {
    if (history.length === 0) return;

    setReplayLimit(history.length - 1);
    setReplayIndex(0);
    setReplayPlaying(true);
  };

  const returnToLive = () => {
    setReplayPlaying(false);
    setReplayIndex(null);
  };

  const selectedRobot = state?.robots?.find(
    (r: any) => r.id === selected?.id
  );

  const selectedTask = state?.tasks?.find(
    (t: any) => t.id === selected?.id
  );

  const hasPendingRoutes = (liveState?.robots ?? []).some(
    (r: any) => r.route?.length > 0
  );

  const simStatus = liveState?.running
    ? 'RUNNING'
    : hasPendingRoutes
      ? 'PAUSED'
      : 'READY';

  return (
    <main className="shell">

      {/* Header */}
      <header className="topbar">
        <div>
          <div className="brand">
            RoboBid <span>WAREHOUSE AUTONOMY LAB</span>
          </div>

          <p>
            Marginal-cost task allocation · interactive warehouse simulation
          </p>
        </div>

        <div className="topmeta">
          <span className="live-dot" />
          Backend connected
          <b>{liveState?.robots?.length ?? 0} robots</b>
          <b>{liveState?.tasks?.length ?? 0} tasks</b>
        </div>
      </header>

      {/* Navigation */}
      <nav className="tabs">
        {TABS.map((x, i) => (
          <button
            className={tab === i ? 'active' : ''}
            onClick={() => setTab(i)}
            key={x}
          >
            {x}
          </button>
        ))}
      </nav>

      {/* Error message */}
      {error && (
        <div className="error">
          {error}
          <button onClick={() => setError('')}>×</button>
        </div>
      )}

      {/* Warehouse Arena */}
      {tab === 0 && (
        <div className="workspace">

          {/* Sidebar */}
          <aside className="sidebar">

            <section className="panel">
              <div className="panel-head">
                <h3>Scenario controls</h3>

                <span
                  className={`status ${
                    liveState?.running
                      ? 'status-running'
                      : hasPendingRoutes
                        ? 'status-paused'
                        : ''
                  }`}
                >
                  {simStatus}
                </span>
              </div>

              <button
                className={`full ${
                  liveState?.running ? 'pause-btn' : 'primary'
                }`}
                onClick={() =>
                  act(() =>
                    api(
                      liveState?.running
                        ? '/api/simulation/pause'
                        : '/api/simulation/start',
                      {}
                    )
                  )
                }
              >
                {liveState?.running
                  ? '⏸ Pause simulation'
                  : hasPendingRoutes
                    ? '▶ Unpause / Resume simulation'
                    : '▶ Start simulation'}
              </button>

              <div className="button-row">
                <button
                  onClick={() =>
                    act(() =>
                      api(
                        liveState?.running
                          ? '/api/simulation/pause'
                          : '/api/simulation/start',
                        {}
                      )
                    )
                  }
                >
                  {liveState?.running ? '⏸ Pause' : '▶ Unpause'}
                </button>

                <button
                  onClick={() =>
                    act(() => api('/api/simulation/step', {}))
                  }
                >
                  Step event →
                </button>
              </div>

              <hr />

              {/* Simulation speed */}
              <h4>Simulation speed</h4>

              <label>
                Speed <strong>{simSpeed.toFixed(1)}×</strong>
              </label>

              <input
                type="range"
                min="0.5"
                max="3"
                step="0.5"
                value={simSpeed}
                onChange={(e) => setSimSpeed(Number(e.target.value))}
              />

              <div className="button-row">
                <button onClick={() => setSimSpeed(0.5)}>0.5×</button>
                <button onClick={() => setSimSpeed(1)}>1×</button>
                <button onClick={() => setSimSpeed(2)}>2×</button>
                <button onClick={() => setSimSpeed(3)}>3×</button>
              </div>

              <hr />

              {/* Replay controls */}
              <h4>Simulation replay</h4>

              <div className="button-row">
                <button
                  onClick={startReplay}
                  disabled={history.length === 0}
                >
                  ↺ Replay
                </button>

                <button
                  onClick={() => setReplayPlaying((v) => !v)}
                  disabled={replayIndex === null}
                >
                  {replayPlaying ? 'Pause replay' : 'Play replay'}
                </button>
              </div>

              <div className="button-row">
                <button
                  onClick={restartReplay}
                  disabled={history.length === 0}
                >
                  Restart replay
                </button>

                <button onClick={returnToLive}>
                  Live view
                </button>
              </div>

              <label>
                Replay timeline
                <strong>
                  {replayIndex === null
                    ? 'LIVE'
                    : `${replayIndex + 1} / ${history.length}`}
                </strong>
              </label>

              <input
                type="range"
                min="0"
                max={Math.max(0, replayLimit)}
                value={
                  replayIndex === null
                    ? Math.max(0, replayLimit)
                    : Math.min(replayIndex, replayLimit)
                }
                disabled={history.length === 0}
                onChange={(e) => {
                  setReplayPlaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
              />

              <small className="muted">
                Stored snapshots: {history.length} / 500
              </small>

              <hr />

              {/* Warehouse layout controls */}
              <h4>Warehouse layout</h4>

              <button
                className="full subtle"
                onClick={() =>
                  act(() => api('/api/reset', {}))
                }
              >
                Reset warehouse
              </button>

              <button
                className="full"
                onClick={() =>
                  act(() => api('/api/layout/randomize', {}))
                }
              >
                ⟳ Randomize warehouse layout
              </button>

              <hr />

              {/* Add robot */}
              <h4>Add autonomous robot</h4>

              <label>
                Initial battery <strong>{battery}%</strong>
              </label>

              <input
                type="range"
                min="10"
                max="100"
                value={battery}
                onChange={(e) => setBattery(+e.target.value)}
              />

              <button
                className="full"
                onClick={() => {
                  setMode('robot');
                  setFirst(null);
                }}
              >
                ＋ Add Robot · select floor tile
              </button>

              <hr />

              {/* Create task */}
              <h4>Create pickup & delivery task</h4>

              <label>
                Payload requirement <strong>{payload} kg</strong>
              </label>

              <input
                type="range"
                min="1"
                max="8"
                value={payload}
                onChange={(e) => setPayload(+e.target.value)}
              />

              <button
                className="full"
                onClick={() => {
                  setMode('task');
                  setFirst(null);
                }}
              >
                ＋ Add Task · select pickup, then delivery
              </button>

              {mode !== 'none' && (
                <div className="mode-note">
                  {mode === 'robot'
                    ? 'Click an empty aisle tile to place robot.'
                    : first
                      ? `Pickup selected at ${first}. Now choose delivery.`
                      : 'Choose pickup location on warehouse floor.'}

                  <button
                    onClick={() => {
                      setMode('none');
                      setFirst(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>

            {/* Fleet overview */}
            <section className="panel">
              <h3>Fleet overview ({state?.robots?.length ?? 0})</h3>

              {(state?.robots ?? []).map((r: any) => (
                <div
                  className={`robot-card-row ${
                    selected?.id === r.id ? 'chosen' : ''
                  }`}
                  key={r.id}
                >
                  <button
                    className="robot-card-select"
                    onClick={() =>
                      setSelected({ kind: 'robot', id: r.id })
                    }
                  >
                    <span className="robot-chip">{r.id}</span>

                    <span>
                      <b>{r.status}</b>
                      <small>
                        {r.workload} stops · {r.payload}/{r.capacity} kg
                      </small>
                    </span>

                    <strong>{Math.round(r.battery_pct)}%</strong>
                  </button>

                  <button
                    className="delete-icon-btn"
                    title={`Remove robot ${r.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selected?.id === r.id) setSelected(null);
                      act(() => api(`/api/robots/${r.id}/delete`, {}));
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}

              {!state?.robots?.length && (
                <p className="muted">
                  No robots yet. Add one to begin.
                </p>
              )}
            </section>

            {/* Tasks overview */}
            <section className="panel">
              <h3>Warehouse tasks ({state?.tasks?.length ?? 0})</h3>

              <div className="task-list">
                {(state?.tasks ?? []).map((t: any) => (
                  <div
                    className={`task-card-row ${
                      selected?.id === t.id ? 'chosen' : ''
                    }`}
                    key={t.id}
                  >
                    <button
                      className="task-card-select"
                      onClick={() =>
                        setSelected({ kind: 'task', id: t.id })
                      }
                    >
                      <span className={`task-badge status-${t.status}`}>
                        {t.id}
                      </span>

                      <span>
                        <b>{t.status}</b>
                        <small>
                          ({t.px},{t.py}) → ({t.dx},{t.dy}) · {t.payload} kg
                        </small>
                      </span>

                      {t.robot && (
                        <small className="assigned-bot">{t.robot}</small>
                      )}
                    </button>

                    <button
                      className="delete-icon-btn"
                      title={`Remove task ${t.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (selected?.id === t.id) setSelected(null);
                        act(() => api(`/api/tasks/${t.id}/delete`, {}));
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))}

                {!state?.tasks?.length && (
                  <p className="muted">
                    No tasks yet. Create one to begin.
                  </p>
                )}
              </div>
            </section>
          </aside>

          {/* Warehouse floor */}
          <section className="arena-panel">
            <div className="arena-title">
              <div>
                <h2>Warehouse floor</h2>
                <p>
                  Graph-connected aisles · rack obstacles · live robot routes
                </p>
              </div>

              <span>
                {state?.layout?.[0]?.length} × {state?.layout?.length} grid
              </span>
            </div>

            <Arena
              state={state}
              mode={mode}
              onCell={cell}
              onSelect={(kind, id) =>
                setSelected({ kind, id })
              }
              selected={selected}
              speed={simSpeed}
            />

            <div className="legend">
              <span><i className="rack" />Storage rack</span>
              <span><i className="bot" />AMR</span>
              <span><i className="pickup" />Pickup</span>
              <span><i className="delivery" />Delivery</span>
              <span><i className="route" />Planned route</span>
            </div>
          </section>

          {/* Inspector */}
          <aside className="inspector">

            <section className="panel">
              <h3>
                {selectedRobot
                  ? 'Robot inspector'
                  : selectedTask
                    ? 'Task inspector'
                    : replayIndex !== null
                      ? 'Replay state'
                      : 'Live state'}
              </h3>

              {selectedRobot ? (
                <>
                  <div className="big-stat">
                    {Math.round(selectedRobot.battery_pct)}
                    <small>% battery</small>
                  </div>

                  <div className="stat-grid">
                    <div>
                      <small>Energy</small>
                      <b>{selectedRobot.battery.toFixed(1)}</b>
                    </div>

                    <div>
                      <small>Payload</small>
                      <b>
                        {selectedRobot.payload}/{selectedRobot.capacity} kg
                      </b>
                    </div>

                    <div>
                      <small>Route stops</small>
                      <b>{selectedRobot.workload}</b>
                    </div>

                    <div>
                      <small>Completed</small>
                      <b>{selectedRobot.completed}</b>
                    </div>

                    <div>
                      <small>Position</small>
                      <b>{selectedRobot.x},{selectedRobot.y}</b>
                    </div>

                    <div>
                      <small>Status</small>
                      <b>{selectedRobot.status}</b>
                    </div>
                  </div>

                  <div className="inspector-actions">
                    <h4>Modify Robot {selectedRobot.id}</h4>

                    <label>
                      Battery level: <strong>{Math.round(selectedRobot.battery_pct)}%</strong>
                    </label>

                    <div className="button-row">
                      <button
                        onClick={() =>
                          act(() =>
                            api(`/api/robots/${selectedRobot.id}/update`, {
                              recharge: true,
                            })
                          )
                        }
                      >
                        ⚡ Recharge 100%
                      </button>

                      <button
                        onClick={() =>
                          act(() =>
                            api(`/api/robots/${selectedRobot.id}/update`, {
                              battery_pct: 50,
                            })
                          )
                        }
                      >
                        Set 50%
                      </button>

                      <button
                        onClick={() =>
                          act(() =>
                            api(`/api/robots/${selectedRobot.id}/update`, {
                              battery_pct: 20,
                            })
                          )
                        }
                      >
                        Set 20%
                      </button>
                    </div>

                    <input
                      type="range"
                      min="5"
                      max="100"
                      value={Math.round(selectedRobot.battery_pct)}
                      style={{ marginTop: '8px' }}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        act(() =>
                          api(`/api/robots/${selectedRobot.id}/update`, {
                            battery_pct: val,
                          })
                        );
                      }}
                    />

                    <button
                      className="full danger"
                      style={{ marginTop: '12px' }}
                      onClick={() => {
                        const rid = selectedRobot.id;
                        setSelected(null);
                        act(() => api(`/api/robots/${rid}/delete`, {}));
                      }}
                    >
                      🗑 Remove Robot {selectedRobot.id}
                    </button>
                  </div>
                </>
              ) : selectedTask ? (
                <>
                  <div className="big-stat">{selectedTask.id}</div>

                  <p>
                    Pickup ({selectedTask.px},{selectedTask.py}) →
                    Delivery ({selectedTask.dx},{selectedTask.dy})
                  </p>

                  <p>Payload: {selectedTask.payload} kg</p>

                  <p>
                    Status: <b>{selectedTask.status}</b>
                  </p>

                  <p>
                    Assigned robot: {selectedTask.robot ?? '—'}
                  </p>

                  <button
                    className="full danger"
                    style={{ marginTop: '14px' }}
                    onClick={() => {
                      const tid = selectedTask.id;
                      setSelected(null);
                      act(() => api(`/api/tasks/${tid}/delete`, {}));
                    }}
                  >
                    🗑 Remove Task {selectedTask.id}
                  </button>
                </>
              ) : (
                <div className="stat-grid">
                  <div>
                    <small>Robots</small>
                    <b>{state?.metrics?.robots ?? 0}</b>
                  </div>

                  <div>
                    <small>Total tasks</small>
                    <b>{state?.metrics?.tasks ?? 0}</b>
                  </div>

                  <div>
                    <small>Completed</small>
                    <b>{state?.metrics?.completed ?? 0}</b>
                  </div>

                  <div>
                    <small>Auctions</small>
                    <b>{state?.metrics?.auctions ?? 0}</b>
                  </div>

                  <div>
                    <small>Distance</small>
                    <b>{state?.metrics?.distance ?? 0}</b>
                  </div>

                  <div>
                    <small>Energy used</small>
                    <b>{state?.metrics?.energy ?? 0}</b>
                  </div>
                </div>
              )}
            </section>

            {/* Recent events */}
            <section className="panel">
              <h3>Recent events</h3>

              <div className="event-list">
                {[...(state?.events ?? [])]
                  .slice(-10)
                  .reverse()
                  .map((e: any) => (
                    <div className="event" key={e.seq}>
                      <small>#{e.seq}</small>
                      <span>{e.type.split('_').join(' ')}</span>
                      <b>
                        {e.robot_id ?? e.task_id ?? e.winner ?? ''}
                      </b>
                    </div>
                  ))}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* Auction Inspector */}
      {tab === 1 && (
        <section className="analysis-panel">
          <h2>Auction Inspector</h2>

          <p className="muted">
            Every auction is recorded with each robot's feasible route-insertion cost.
          </p>

          {(state?.auctions ?? [])
            .slice()
            .reverse()
            .map((a: any) => (
              <article className="auction-card" key={a.task_id}>
                <h3>
                  {a.task_id} ·{' '}
                  {a.winner
                    ? `${a.winner} selected`
                    : 'No feasible robot'}
                </h3>

                <p>{a.reason}</p>

                <table>
                  <thead>
                    <tr>
                      <th>Robot</th>
                      <th>Feasibility</th>
                      <th>Base cost</th>
                      <th>New route cost</th>
                      <th>Marginal bid</th>
                      <th>Cost terms</th>
                    </tr>
                  </thead>

                  <tbody>
                    {a.bids.map((b: any) => (
                      <tr
                        key={b.robot_id}
                        className={
                          a.winner === b.robot_id ? 'winner' : ''
                        }
                      >
                        <td>{b.robot_id}</td>
                        <td>
                          {b.feasible ? 'Eligible' : b.reason}
                        </td>
                        <td>{b.base_cost.toFixed(2)}</td>
                        <td>{b.new_cost?.toFixed(2) ?? '—'}</td>
                        <td>{b.true_marginal?.toFixed(2) ?? '—'}</td>
                        <td>
                          {Object.entries(b.breakdown ?? {})
                            .map(
                              ([k, v]) =>
                                `${k}: ${(v as number).toFixed(2)}`
                            )
                            .join(' · ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>
            ))}
        </section>
      )}

      {/* Game Theory Lab */}
      {tab === 2 && (
        <section className="analysis-panel">
          <h2>Game Theory Lab</h2>

          <p className="muted">
            The allocation is a cost-minimization game: robots are players,
            candidate task acceptance is the allocation action, and utility
            is defined as negative marginal cost.
          </p>

          <div className="panel">
            <h3>Robot × task marginal-cost matrix</h3>

            <table>
              <thead>
                <tr>
                  <th>Robot / Task</th>

                  {(state?.tasks ?? []).map((t: any) => (
                    <th key={t.id}>{t.id}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {(state?.robots ?? []).map((r: any) => (
                  <tr key={r.id}>
                    <td>{r.id}</td>

                    {(state?.tasks ?? []).map((t: any) => (
                      <td key={t.id}>
                        {state?.auctions
                          ?.find((a: any) => a.task_id === t.id)
                          ?.bids?.find(
                            (b: any) => b.robot_id === r.id
                          )
                          ?.true_marginal?.toFixed(2) ??
                          'Infeasible / not evaluated'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="muted">
              Utility = − marginal cost. A negative cost is not shown as a
              monetary payment. This matrix alone is not a complete strategic
              normal-form game; no Nash-equilibrium claim is made.
            </p>
          </div>

          <div className="panel">
            <h3>How to interpret the allocation</h3>

            <p>
              <b>Players:</b> robots. <b>Actions:</b> feasible pickup-and-delivery
              route insertions. <b>Cost:</b> extra route operational cost.
              <b>Payoff:</b> negative marginal cost. <b>Outcome:</b> the lowest
              feasible marginal-cost robot receives the task. Individual
              efficiency need not guarantee fleet-wide optimality across
              sequential tasks.
            </p>
          </div>
        </section>
      )}

      {/* Experiments & Insights */}
      {tab === 3 && (
        <section className="analysis-panel">
          <h2>Experiments & Insights</h2>

          <div className="metric-cards">
            {Object.entries(state?.metrics ?? {}).map(([k, v]) => (
              <div className="panel" key={k}>
                <small>{k.split('_').join(' ')}</small>
                <b>{String(v)}</b>
              </div>
            ))}
          </div>

          <div className="panel">
            <h3>Model assumptions</h3>

            <p>
              Path distance is measured in traversable warehouse grid cells.
              Robot speed is fixed at 1 cell/time-unit, energy use is 1
              energy-unit/cell, battery capacity is 300 units and reserve is
              30 units. Payload capacity is 8 kg for the homogeneous fleet.
              Cost = distance + 0.05 × route time + 0.1 × energy. These are
              explicit simulator assumptions, not proprietary industrial
              coefficients.
            </p>

            <p>
              Traffic congestion is not yet included in the active bid
              calculation. It remains a documented limitation rather than
              a fabricated random penalty.
            </p>
          </div>
        </section>
      )}

      <footer>
        RoboBid · Research simulator · All bid values are generated by backend route-insertion calculations.
      </footer>
    </main>
  );
}
