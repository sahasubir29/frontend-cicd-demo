import { useState, useEffect, useCallback } from "react";
import { getDprStatus } from "./dprApi";

function key(endpoint) {
  const u = JSON.parse(localStorage.getItem("user") || "{}") || {};
  return (
    "dpr.history.v1:" +
    endpoint +
    ":" +
    (u.id ?? u.username ?? u.dpacompass_username ?? "guest")
  );
}
function read(endpoint) {
  try {
    return JSON.parse(localStorage.getItem(key(endpoint)) || "[]").filter(
      (r) => r.public_audit_id,
    );
  } catch {
    return [];
  }
}
export function rememberDpr(endpoint, row) {
  const next = [
    row,
    ...read(endpoint).filter((r) => r.public_audit_id !== row.public_audit_id),
  ];
  try {
    localStorage.setItem(key(endpoint), JSON.stringify(next));
  } catch {}
  return next;
}
export function useDprHistory(endpoint, seed) {
  const [rows, setRows] = useState(() => {
    const old = read(endpoint);
    return seed && !old.some((x) => x.public_audit_id === seed.public_audit_id)
      ? [seed, ...old]
      : old;
  });
  const [error, setError] = useState(""),
    [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((x) => x + 1), []);
  const add = useCallback(
    async (value) => {
      const id = value.trim();
      if (!id) return;
      try {
        const data = await getDprStatus(
          endpoint,
          id,
          AbortSignal.timeout(15000),
        );
        if (!data.status || data.public_audit_id !== id)
          throw new Error("Unexpected scan status response.");
        const row = {
          public_audit_id: id,
          status: data.status,
          url: data.url,
          created_at: data.created_at,
        };
        rememberDpr(endpoint, row);
        setRows((old) => [row, ...old.filter((r) => r.public_audit_id !== id)]);
        setError("");
        refresh();
      } catch (e) {
        setError(e.message);
      }
    },
    [endpoint, refresh],
  );
  const ids = JSON.stringify(rows.map((r) => r.public_audit_id));
  useEffect(() => {
    let stopped = false,
      timer,
      controller;
    async function poll(pending) {
      if (!pending.length) return;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const next = [],
        updates = new Map();
      let failed = 0;
      for (let i = 0; i < pending.length && !stopped; i += 5) {
        await Promise.all(
          pending.slice(i, i + 5).map(async (id) => {
            try {
              const data = await getDprStatus(endpoint, id, controller.signal);
              if (stopped) return;
              if (!data.status || data.public_audit_id !== id)
                throw new Error();
              const row = {
                public_audit_id: id,
                status: data.status,
                url: data.url,
                created_at: data.created_at,
              };
              updates.set(id, row);
              if (!["FAILED", "COMPLETED"].includes(data.status.toUpperCase()))
                next.push(id);
            } catch (e) {
              failed++;
              if (e.status !== 404) next.push(id);
            }
          }),
        );
      }
      clearTimeout(timeout);
      if (stopped) return;
      setRows((old) =>
        old.map((r) => ({ ...r, ...updates.get(r.public_audit_id) })),
      );
      setError(
        failed
          ? "Some DPR statuses could not be refreshed. Showing the last known status."
          : "",
      );
      if (next.length)
        timer = setTimeout(() => poll(next), failed ? 15000 : 5000);
    }
    poll(JSON.parse(ids));
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [endpoint, version, ids]);
  return { rows, error, refresh, add };
}
