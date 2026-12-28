const baseUrl = (import.meta.env.VITE_DPR_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");

export const DPR_ENDPOINT = `${baseUrl}/api/dpr/scans/`;


const base = (s) => s.replace(/\/+$/, "") + "/";


async function request(url, options = {}) {

  const res = await fetch(url, { cache: "no-store", ...options });

  const data = await res.json().catch(() => null);

  if (!res.ok || !data || typeof data !== "object" || Array.isArray(data)) {
    const error = new Error(
      data?.error ||
        data?.detail ||
        "Unexpected DPR response (HTTP " + res.status + ")",
    );
    error.status = res.status;
    throw error;
  }
  return data;
}


export async function startDpr(endpoint, url, id, single) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 45000);
  try {

    const data = await request(base(endpoint), {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        public_audit_id: String(id),
        url,
        crawl_mode: single ? "selected" : "full",
      }),
    });
    if (!data.public_audit_id)
      throw new Error("DPR response is missing the public audit ID.");
    return data;
  } finally {
    clearTimeout(timer);
  }
}
export function getResults(endpoint, id, signal) {
  if (!id || /^\.{1,2}$/.test(id)) throw new Error("Invalid audit ID");
  return request(base(endpoint) + encodeURIComponent(id) + "/results/v2/", {
    signal,
  });
}
export function isFinal(d) {
  const done = (s) =>
    [
      "completed",
      "completed_with_limits",
      "partial",
      "failed",
      "not_available",
      "skipped",
      "cancelled",
    ].includes(String(s).toLowerCase());
  return (
    done(d.scan_status || d.status) &&
    (!d.grievance?.status || done(d.grievance.status)) &&
    (!d.grievance_module_status || done(d.grievance_module_status)) &&
    (!d.consent_withdrawal ||
      done(d.consent_withdrawal.status || d.consent_withdrawal.database_status))
  );
}

export function getDprStatus(endpoint, id, signal) {
  if (!id || /^\.{1,2}$/.test(id)) throw new Error("Invalid public audit ID");
  return request(base(endpoint) + encodeURIComponent(id) + "/", { signal });
}



// ==========================================================
// DPR SCAN HISTORY
// ==========================================================

export const DPR_LIST_ENDPOINT = `${baseUrl}/api/dpr/list/`;

export async function getDprScans() {
    const response = await fetch(DPR_LIST_ENDPOINT, {
        method: "GET",
        cache: "no-store",
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(
            data?.error ||
            data?.detail ||
            "Unable to retrieve DPR scan history."
        );
    }

    const payload = data?.data ?? data;

    const records = Array.isArray(payload)
        ? payload
        : payload?.results ??
          payload?.scans ??
          payload?.records ??
          payload?.items;

    if (!Array.isArray(records)) {
        throw new Error("Unexpected DPR scan history response.");
    }

    return records;
}