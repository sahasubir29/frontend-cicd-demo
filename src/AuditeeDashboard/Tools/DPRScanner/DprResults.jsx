import WithdrawalSummary, { describeWithdrawal } from "./WithdrawalSummary";
import ConsentWithdrawal from "./ConsentWithdrawal";
import React, { useEffect, useState } from "react";
import { DPR_ENDPOINT, getResults, isFinal } from "./dprApi";
import "./dpr.css";
const list = (x) => (Array.isArray(x) ? x : []);
const label = (x) =>
  String(x || "Unavailable")
    .replaceAll("_", " ")
    .toLowerCase();
const titles = {
  CW01: "Withdrawal availability",
  CW02: "Withdrawal controls",
  CW03: "Control accessibility",
  CW04: "Instructions",
  CW05: "Contact channels",
  CW06: "Clarity and barriers",
};
function safe(value, base) {
  if (!value) return;
  try {
    let u = new URL(value, base);
    if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password)
      return u.href;
  } catch {}
}
function Link({ url, children }) {
  return safe(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children || url} ↗
    </a>
  ) : (
    <span>{children || "Source unavailable"}</span>
  );
}
function Status({ value }) {
  const s = label(value);
  return (
    <span
      className={
        "dr-pill " +
        (["completed", "detected", "pass", "withdrawal found"].includes(s)
          ? "good"
          : s === "failed"
            ? "bad"
            : "")
      }
    >
      {s}
    </span>
  );
}
function Evidence({ files, endpoint }) {
  const [active, set] = useState(null);
  if (!files.length) return <p>No evidence files returned.</p>;
  return (
    <>
      <div className="dr-files">
        {files.map((f, i) => {
          const url = safe(
              f.file_url,
              new URL(endpoint, window.location.href).href,
            ),
            img = f.evidence_type === "SCREENSHOT";
          return (
            <div key={i}>
              {!url ? (
                "Unavailable"
              ) : img ? (
                <button onClick={() => set(url)}>
                  View screenshot {i + 1} ↗
                </button>
              ) : (
                <Link url={url}>Open {f.evidence_type || "file"} ↗</Link>
              )}
              <small title={f.page_url}>
                {f.metadata?.title || f.page_url}
              </small>
            </div>
          );
        })}
      </div>
      {active && (
        <dialog
          aria-label="Screenshot preview"
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onClose={() => set(null)}
        >
          <button autoFocus onClick={() => set(null)}>
            Close ×
          </button>{" "}
          <Link url={active}>Original</Link>
          <img
            src={active}
            referrerPolicy="no-referrer"
            alt="Captured scan evidence"
            onError={(e) => {
              e.target.alt = "Screenshot unreachable. Check the media server.";
            }}
          />
        </dialog>
      )}
    </>
  );
}
export default function DprResults({
  audit,
  target,
  endpoint = DPR_ENDPOINT,
  onBack,
  onOthers,
  keywords = [],
  sample,
  initialTab = "Overview",
}) {
  const [data, setData] = useState(sample),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0),
    [tab, setTab] = useState(initialTab),
    [q, search] = useState(keywords.join(" "));
  useEffect(() => {
    if (sample) return;
    let stopped = false,
      next,
      controller,
      attempts = 0,
      failures = 0;
    setError("");
    setData(null);
    async function poll() {
      controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const d = await getResults(endpoint, audit, controller.signal);
        if (stopped) return;
        if (!d.status && !d.scan_status)
          throw Object.assign(new Error("Missing scan status"), {
            status: 400,
          });
        setData(d);
        failures = 0;
        if (isFinal(d)) return;
      } catch (e) {
        if (stopped) return;
        if (
          ++failures >= 3 ||
          (e.status >= 400 && e.status < 500 && e.status !== 429)
        ) {
          setError(e.message);
          return;
        }
      } finally {
        clearTimeout(timer);
      }
      if (++attempts >= 200) {
        setError("Polling paused. The scan may still be running.");
        return;
      }
      next = setTimeout(poll, failures ? 6000 : 3000);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(next);
      controller?.abort();
    };
  }, [audit, endpoint, retry, sample]);
  const raw = data || {},
    gr = raw.grievance;
  const d = {
      ...raw,
      status: raw.scan_status || raw.status,
      grievance_module_status: gr?.status || raw.grievance_module_status,
      grievance_officer_information:
        gr?.details?.officer_information || raw.grievance_officer_information,
      grievance_submission_form:
        gr?.details?.submission_forms || raw.grievance_submission_form,
      evidence: gr?.evidence || raw.evidence,
    },
    c = d.consent_withdrawal || {},
    f = c.findings || {},
    pages = list(f.pages),
    checks = list(f.assessments),
    off = list(d.grievance_officer_information?.officers),
    forms = list(d.grievance_submission_form?.forms);
  const ge = [
      ...list(d.evidence?.screenshots).map((e) => ({
        ...e,
        evidence_type: "SCREENSHOT",
      })),
      ...list(d.evidence?.html_files).map((e) => ({
        ...e,
        evidence_type: "HTML",
      })),
    ],
    ce = Array.isArray(c.evidence)
      ? c.evidence
      : [...list(c.evidence?.screenshots), ...list(c.evidence?.html_files)]
          .filter((e) => !e.capture_status || e.capture_status === "CAPTURED")
          .map((e) => ({
            ...e,
            file_url: e.url || e.file_url,
            evidence_type: e.type || e.evidence_type,
            module: "CONSENT_WITHDRAWAL",
          }));
  const compact = !!(
      c.mechanisms ||
      c.journeys ||
      (raw.scan_status && !c.findings)
    ),
    info = describeWithdrawal(c);
  const g =
    d.grievance_module_status ||
    (d.grievance_result_available === false ? "Unavailable" : d.status);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (...values) =>
    !terms.length ||
    terms.some((t) =>
      values.flat(Infinity).join(" ").toLowerCase().includes(t),
    );
  const officerRows = off.filter((o) =>
    match(
      "grievance officer",
      o.officer_name,
      o.grievance_email,
      o.contact_number,
      o.source_url,
    ),
  );
  const formRows = forms.filter((x) =>
    match("grievance submission form", x.form_url),
  );
  const groups = checks
    .map((a) => ({
      ...a,
      rows: pages
        .flatMap((p) =>
          list(p.assessments)
            .filter((b) => b.check_id === a.check_id)
            .map((b) => ({ p, b })),
        )
        .filter(({ p, b }) =>
          match(
            "consent withdrawal",
            a.check_id,
            titles[a.check_id],
            a.status,
            a.observations,
            p.url,
            b.summary,
            b.status,
            b.observations,
          ),
        ),
    }))
    .filter(
      (a) =>
        a.rows.length ||
        match(
          "consent withdrawal",
          a.check_id,
          titles[a.check_id],
          a.status,
          a.observations,
          a.summary,
        ),
    );
  const files = [...ge, ...ce].filter((x) =>
    match(
      x.module || "grievance",
      x.evidence_type,
      x.page_url,
      x.metadata?.check_ids,
    ),
  );
  const tabs = ["Overview", "Grievance", "Consent withdrawal", "Evidence"];
  const metrics = [
    ["Officer candidates", off.length, 1],
    ["Submission forms", forms.length, 1],
    compact
      ? ["Withdrawal mechanisms", info.total, 2]
      : ["Withdrawal checks", checks.length, 2],
    ["Evidence files", ge.length + ce.length, 3],
  ];
  const moduleCard = (i, status, desc) => (
    <button className="dr-card" onClick={() => setTab(tabs[i])}>
      <Status value={status} />
      <h3>{tabs[i]}</h3>
      <p>{desc}</p>
      <strong>Explore findings →</strong>
    </button>
  );
  return (
    <div className="dr">
      <div className="dr-toolbar">
        {onBack && <button onClick={onBack}>← My Scans</button>}
        {onOthers && (
          <button onClick={onOthers}>Other scanner results →</button>
        )}
        {!sample && (
          <button onClick={() => setRetry((n) => n + 1)}>
            Refresh results
          </button>
        )}
      </div>
      <header>
        <small>
          {sample ? "SAMPLE REPORT" : "DPR ASSESSMENT"}　 /　{audit}
        </small>
        <h1>Data Principal Rights</h1>
        <Link url={target || raw.url || f.target_url} />
      </header>
      {error && (
        <p role="alert">
          {error} Use Refresh results to retry without starting a new scan.
        </p>
      )}
      {!error && !sample && (!data || !isFinal(d)) && (
        <p role="status">Checking scan progress… {data && label(d.status)}</p>
      )}
      {data && (
        <>
          <nav>
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          {tab === "Overview" ? (
            <>
              <div className="dr-grid">
                {metrics.map(([name, n, i]) => (
                  <button key={name} onClick={() => setTab(tabs[i])}>
                    <small>{name}</small>
                    <b>{n}</b>
                  </button>
                ))}
              </div>
              <div className="dr-pair">
                {moduleCard(
                  1,
                  g,
                  "Review reported contacts, submission routes and supporting files.",
                )}
                {moduleCard(
                  2,
                  compact ? info.label : c.status,
                  compact
                    ? info.kind +
                        " · Controls: " +
                        info.controls +
                        " · Verified journeys: " +
                        (info.verified ?? "—")
                    : pages.length +
                        " pages assessed · " +
                        checks.filter((a) => a.status === "REVIEW_REQUIRED")
                          .length +
                        " checks require review",
                )}
              </div>
              <p>
                Counts reflect scanner records. Duplicate or misclassified
                contacts may be present. Completion does not establish
                compliance.
              </p>
            </>
          ) : (
            <>
              <div className="dr-toolbar">
                <h2>{tab}</h2>
                <input
                  type="search"
                  value={q}
                  placeholder="Filter findings…"
                  aria-label="Filter results"
                  onChange={(e) => search(e.target.value)}
                />
                {q && <button onClick={() => search("")}>Clear filters</button>}
              </div>
              {tab === tabs[1] && (
                <>
                  <Status value={g} />
                  <h3>Officer candidates · {officerRows.length}</h3>
                  <p>
                    Verify names against the source. Entries without contact
                    details need review.
                  </p>
                  {officerRows.map((o, i) => (
                    <details key={i}>
                      <summary>
                        {o.officer_name || "Unnamed contact"}{" "}
                        <em>
                          {list(o.grievance_email).length +
                          list(o.contact_number).length
                            ? "Contact details"
                            : "Review"}
                        </em>
                      </summary>
                      <p>
                        {[
                          ...list(o.grievance_email),
                          ...list(o.contact_number),
                        ].join(" · ") || "No contact details supplied."}
                      </p>
                      <Link url={o.source_url} />
                    </details>
                  ))}
                  <h3>Submission forms · {formRows.length}</h3>
                  {formRows.map((x, i) => (
                    <p key={i}>
                      <Link url={x.form_url} />
                    </p>
                  ))}
                  <details>
                    <summary>Grievance evidence · {ge.length}</summary>
                    <Evidence files={ge} endpoint={endpoint} />
                  </details>
                </>
              )}
              {tab === tabs[2] && compact && (
                <WithdrawalSummary
                  report={c}
                  files={ce}
                  endpoint={endpoint}
                  match={match}
                  Link={Link}
                  Evidence={Evidence}
                />
              )}
              {tab === tabs[2] && !compact && (
                <ConsentWithdrawal
                  groups={groups}
                  checks={checks}
                  files={ce}
                  titles={titles}
                  moduleStatus={c.status}
                  Evidence={Evidence}
                  Link={Link}
                  endpoint={endpoint}
                />
              )}
              {tab === tabs[3] && (
                <>
                  <p>{files.length} matching files</p>
                  {[
                    ["Grievance", ge],
                    ["Consent withdrawal", ce],
                  ].map(([t, arr]) => (
                    <section key={t}>
                      <h3>{t}</h3>
                      <Evidence
                        endpoint={endpoint}
                        files={arr.filter((x) => files.includes(x))}
                      />
                    </section>
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
