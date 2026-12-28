import React, { useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  CircleDashed,
  FileSearch,
  Lightbulb,
  LayoutList,
  Globe2,
} from "lucide-react";

const steps = {
  CW01: "Follow the route from the page to the withdrawal control. Check whether a user can complete the process.",
  CW02: "Check whether users can withdraw a previously granted consent for each relevant purpose.",
  CW03: "Try the control with a keyboard and confirm it is visible and enabled for the intended user.",
  CW04: "Look for step-by-step instructions near the control, including what happens after withdrawal.",
  CW05: "Verify that the listed channels accept withdrawal requests and lead to a working destination.",
  CW06: "Walk through the steps and document any unclear wording, unnecessary restrictions or dead ends.",
};
const list = (v) => (Array.isArray(v) ? v : []);
const texts = (v) => [
  ...new Set(list(v).filter((s) => typeof s === "string" && s.trim())),
];
const code = (v) => String(v || "UNKNOWN").toUpperCase();
const statuses = {
  REVIEW_REQUIRED: ["Review required", "review", CircleAlert],
  PARTIALLY_DETECTED: ["Partial", "partial", CircleDashed],
  DETECTED: ["Detected", "found", CircleCheck],
  NOT_DETECTED: ["Not detected", "missing", CircleMinus],
  FAILED: ["Failed", "missing", CircleAlert],
};
function Tag({ value }) {
  const [name, tone, Icon] = statuses[code(value)] || [
    code(value).replaceAll("_", " ").toLowerCase(),
    "neutral",
    CircleDashed,
  ];
  return (
    <span className={"cw-tag cw-" + tone}>
      <Icon size={14} />
      {name}
    </span>
  );
}
function path(url) {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url || "Unknown page";
  }
}
function matchesFile(f, p, b) {
  const meta = f.metadata || {};
  return (
    f.page_url === p.url &&
    (list(b.evidence_ids).includes(meta.evidence_id) ||
      list(meta.check_ids).includes(b.check_id))
  );
}
function signals(p, b) {
  const values = (name, key, ids, field) =>
    texts(
      list(p[name])
        .filter((m) => list(b[ids]).includes(m[key]))
        .map((m) => m[field]),
    );
  const id = b.check_id;
  if (id === "CW05")
    return [
      "Channels mentioned",
      values("channels", "channel_id", "channel_ids", "channel_name"),
    ];
  if (id === "CW04")
    return [
      "Text identified",
      values(
        "instructions",
        "instruction_id",
        "instruction_ids",
        "instruction_text",
      ),
    ];
  return [
    "Related controls",
    values("mechanisms", "mechanism_id", "mechanism_ids", "element_text"),
  ];
}
export default function ConsentWithdrawal({
  groups,
  checks,
  files,
  titles,
  moduleStatus,
  Evidence,
  Link,
  endpoint,
}) {
  const [filter, setFilter] = useState("ALL"),
    [selected, select] = useState(null),
    [page, setPage] = useState(null);
  const states = [...new Set(checks.map((c) => code(c.status)))];
  const current = states.includes(filter) ? filter : "ALL";
  const visible = groups.filter(
    (g) => current === "ALL" || code(g.status) === current,
  );
  const a = visible.find((x) => x.check_id === selected) || visible[0];
  const rows = a?.rows || [];
  const row = rows.find((x) => x.p.url === page) || rows[0];
  const { p, b } = row || {};
  const linked = row ? files.filter((f) => matchesFile(f, p, b)) : [];
  const [heading, items] = row ? signals(p, b) : ["", []];
  const advice = texts([
    ...list(b?.recommendations),
    ...list(a?.recommendations),
  ]);
  const observations = texts([
    ...list(b?.observations),
    ...list(b?.barrier_reasons),
    ...list(b?.limitations),
  ]).filter((t) => t !== b?.summary);
  const summary = a?.observations?.[0];
  return (
    <section className="cw" aria-label="Withdrawal findings">
      <div
        className="cw-filter"
        role="group"
        aria-label="Filter checks by status"
      >
        {["ALL", ...states].map((s) => (
          <button
            key={s}
            aria-pressed={s === current}
            onClick={() => setFilter(s)}
          >
            {s === "ALL"
              ? "All checks"
              : statuses[s]?.[0] || s.replaceAll("_", " ")}{" "}
            <b>
              {groups.filter((c) => s === "ALL" || code(c.status) === s).length}
            </b>
          </button>
        ))}
        <small>
          Scan ·{" "}
          {String(moduleStatus || "unavailable")
            .replaceAll("_", " ")
            .toLowerCase()}
        </small>
      </div>
      {!a ? (
        <div className="cw-empty">
          {!checks.length
            ? "No withdrawal checks are available for this scan."
            : "No matching checks. Clear the search or choose another status."}
        </div>
      ) : (
        <div className="cw-layout">
          <div className="cw-index">
            <div className="cw-caption">
              <LayoutList size={16} /> Assessment checks
            </div>
            {visible.map((c) => (
              <button
                key={c.check_id}
                className="cw-choice"
                aria-pressed={a === c}
                onClick={() => select(c.check_id)}
              >
                <span className="cw-code">{c.check_id}</span>
                <span>
                  {titles[c.check_id] || c.check_id}
                  <Tag value={c.status} />
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <article className="cw-panel" aria-live="polite">
            <div className="cw-between">
              <div className="cw-caption">{a.check_id} · Overall finding</div>
              <Tag value={a.status} />
            </div>
            <h3>{titles[a.check_id] || a.check_id}</h3>
            <p>{typeof summary === "string" ? summary : a.summary}</p>
            {texts(a.observations).length > 1 && (
              <details className="cw-notes">
                <summary>
                  All observations ({texts(a.observations).length})
                </summary>
                {texts(a.observations).map((t) => (
                  <p key={t}>{t}</p>
                ))}
              </details>
            )}
            {row ? (
              <>
                <div className="cw-pages">
                  <div className="cw-caption">
                    <Globe2 size={15} /> Pages · {rows.length}
                  </div>
                  <div className="cw-switch">
                    {rows.map(({ p: site }, i) => (
                      <button
                        key={i}
                        title={site.url}
                        aria-pressed={p === site}
                        onClick={() => setPage(site.url)}
                      >
                        {path(site.url) === "/" ? "Home" : path(site.url)}
                      </button>
                    ))}
                  </div>
                  <div className="cw-finding">
                    <div className="cw-between">
                      <Tag value={b.status} />
                      <Link url={p.url}>
                        Open page <ArrowUpRight size={14} />
                      </Link>
                    </div>
                    <p>{b.summary || "No page summary provided."}</p>
                    {observations.map((t) => (
                      <small key={t}>{t}</small>
                    ))}
                    {items.length > 0 && (
                      <div className="cw-items">
                        <small>{heading}</small>
                        {items.map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <p>No matching page assessments.</p>
            )}
            {advice.length ||
            (steps[a.check_id] &&
              code(b?.status || a.status) !== "DETECTED") ? (
              <div className="cw-advice">
                <Lightbulb size={19} />
                <div>
                  <b>
                    {advice.length
                      ? "Scanner recommendation"
                      : "Suggested manual check"}
                  </b>
                  <p>{advice.join(" ") || steps[a.check_id]}</p>
                </div>
              </div>
            ) : null}
            {row && (
              <div className="cw-proof">
                <div className="cw-caption">
                  <FileSearch size={16} /> Linked evidence · {linked.length}
                </div>
                {linked.length ? (
                  <Evidence
                    key={a.check_id + p.url}
                    files={linked}
                    endpoint={endpoint}
                  />
                ) : (
                  <p>
                    No files are linked to this check on this page. See Evidence
                    for the complete scan.
                  </p>
                )}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
