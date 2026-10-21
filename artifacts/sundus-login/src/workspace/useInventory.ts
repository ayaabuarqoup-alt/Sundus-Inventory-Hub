import { useEffect, useRef, useState } from "react";
import { type Draft } from "./data";
import { membersFor } from "./members";
import { HOUR, inventoryFor, seed, transition, type Command } from "./workflow";

export function useInventory() {
  const [state, setState] = useState(() => seed(Date.now()));
  const stateRef = useRef(state);
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  const run = (command: Command) => {
    const time = Date.now() + offset.current;
    const result = transition(stateRef.current, command, time);
    stateRef.current = result.state;
    setState(result.state);
    setNow(time);
    return result;
  };
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const tick = () => runRef.current({ kind: "tick" });
    const interval = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const advance = (hours: number) => {
    offset.current += hours * HOUR;
    run({ kind: "tick" });
  };
  const commit = (
    draft: Draft,
    token: string,
    offline: boolean,
    scenario: string,
    actor: string,
  ) => {
    run({ kind: "tick" });
    if (offline || !navigator.onLine) return { error: "offline" };
    if (scenario === "error" || scenario === "conflict")
      return { error: scenario };
    return run({ kind: "create", draft, token, actor });
  };
  return {
    state,
    members: membersFor(state),
    inventory: inventoryFor(state),
    records: state.records,
    activities: state.activities,
    now,
    advance,
    run,
    commit,
  };
}
