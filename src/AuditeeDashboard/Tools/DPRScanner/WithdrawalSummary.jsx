import React, { useState } from "react";
import { CircleCheck, CircleAlert, Route, ArrowUpRight } from "lucide-react";
const list = (x) => (Array.isArray(x) ? x : []);
const count = (x) => (Number.isInteger(x) && x >= 0 ? x : null);
export function describeWithdrawal(c) {
  const m = c.mechanisms || {},
    items = list(m.items),
    j = c.journeys || {},
    verified = count(j.verified);
  const total = Math.max(count(m.total) ?? 0, items.length);
  const direct = items.filter((i) => i.direct_withdrawal === true);
  const found = total > 0 || verified > 0;
  const done = String(c.status).toLowerCase() === "completed";
  const label = found
    ? "Withdrawal found"
    : done && m.total === 0
      ? "Withdrawal not found"
      : "Not assessed";
  const kind = direct.length
    ? "Direct control detected"
    : items.length &&
        items.length === total &&
        items.every((i) => i.direct_withdrawal === false)
      ? "Indirect links only"
      : "Control type unconfirmed";
  return {
    items,
    found,
    total,
    label,
    kind,
    verified,
    discovered: count(j.discovered),
    controls: direct.some((i) => i.visible === true && i.enabled === true)
      ? "Direct control available"
      : "Requires review",
  };
}
function short(url) {
  try {
    return new URL(url).pathname.replace(/^\/$/, "Home");
  } catch {
    return "Unknown page";
  }
}
function flag(x) {
  return x === true ? "Yes" : x === false ? "No" : "Unknown";
}
export default function WithdrawalSummary({
  report,
  files,
  match,
  Link,
  Evidence,
  endpoint,
}) {
  const [active, choose] = useState(null);
  const { found, label, kind, total, items, verified, discovered, controls } =
    describeWithdrawal(report);
  const pages = new Map();
  for (const i of items) {
    if (
      !match(
        "consent withdrawal",
        i.type,
        i.text,
        i.source_url,
        i.destination_url,
        i.direct_withdrawal ? "direct" : "indirect",
      )
    )
      continue;
    const url = i.source_url || "";
    if (!pages.has(url)) pages.set(url, []);
    pages.get(url).push(i);
  }
  const current = pages.has(active) ? active : pages.keys().next().value;
  const rows = pages.get(current) || [],
    grouped = new Map();
  for (const x of rows) {
    const k = JSON.stringify([
      x.type,
      x.text,
      x.destination_url,
      x.visible,
      x.enabled,
      x.direct_withdrawal,
    ]);
    if (!grouped.has(k)) grouped.set(k, { ...x, n: 0 });
    grouped.get(k).n++;
  }
  const evidence = files.filter((x) => current && x.page_url === current);
  return (
    <section className="cw" aria-label="Consent withdrawal findings">
      <div className="cw-metrics">
        <div>
          <span className="cw-caption">
            <CircleCheck size={16} />
            Availability
          </span>
          <h3>{label}</h3>
          <small>{found ? kind : "No route confirmed"}</small>
        </div>
        <div>
          <span className="cw-caption">
            <CircleAlert size={16} />
            Withdrawal controls
          </span>
          <h3>{controls}</h3>
          <small>
            {total} reported · {report.mechanisms?.buttons ?? "—"} buttons ·{" "}
            {report.mechanisms?.forms ?? "—"} forms
          </small>
        </div>
        <div>
          <span className="cw-caption">
            <Route size={16} />
            Withdrawal journeys
          </span>
          <h3>
            {verified ?? "—"} of {discovered ?? "—"} verified
          </h3>
          <small>
            {verified > 0
              ? "Verification reported by scanner"
              : "No verified journey reported"}
          </small>
        </div>
      </div>
      {found && controls === "Requires review" && (
        <div className="cw-advice">
          <CircleAlert size={18} />
          <div>
            <b>Manual review required</b>
            <p>
              The scan found a route, but did not confirm a visible, enabled
              direct control. Check whether a user can withdraw consent at the
              destination.
            </p>
          </div>
        </div>
      )}
      {pages.size ? (
        <div className="cw-layout">
          <div className="cw-index">
            <div className="cw-caption">Source pages · {pages.size}</div>
            {[...pages].map(([url, entries]) => (
              <button
                key={url}
                title={url}
                className="cw-choice"
                aria-pressed={url === current}
                onClick={() => choose(url)}
              >
                <span className="cw-code">{entries.length}</span>
                <span>{short(url)}</span>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
          <article className="cw-panel" aria-live="polite">
            <div className="cw-between">
              <span className="cw-caption">
                Controls on this page · {rows.length}
              </span>
              <Link url={current}>Open page</Link>
            </div>
            {[...grouped.values()].map((r, i) => (
              <section className="cw-route" key={i}>
                <div className="cw-between">
                  <b>
                    {r.text || r.type || "Control"}
                    {r.n > 1 ? " × " + r.n : ""}
                  </b>
                  <span
                    className={
                      "cw-tag " +
                      (r.direct_withdrawal ? "cw-found" : "cw-partial")
                    }
                  >
                    {r.direct_withdrawal === true
                      ? "Direct"
                      : r.direct_withdrawal === false
                        ? "Indirect"
                        : "Unclassified"}{" "}
                    {r.type}
                  </span>
                </div>
                <p>
                  Visible · {flag(r.visible)}　 Enabled · {flag(r.enabled)}
                </p>
                {r.destination_url && (
                  <Link url={r.destination_url}>{r.destination_url}</Link>
                )}
              </section>
            ))}
            <details key={current}>
              <summary>Page evidence · {evidence.length}</summary>
              <Evidence files={evidence} endpoint={endpoint} />
            </details>
          </article>
        </div>
      ) : (
        <p>
          {items.length
            ? "No matching controls. Clear the search to see all items."
            : "No individual controls returned."}
        </p>
      )}
    </section>
  );
}
