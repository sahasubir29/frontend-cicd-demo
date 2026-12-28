import { DPR_ENDPOINT, startDpr } from "./Tools/DPRScanner/dprApi";
import { rememberDpr } from "./Tools/DPRScanner/dprHistory";

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    ShieldCheck,
    ScanSearch,
    Globe,
    ChevronRight,
    Check,
    ArrowRight,
    LockKeyhole,
    Layers3,
    RotateCcw, Loader2, FileCheck,
} from "lucide-react";

// Update this import path if your service file is located elsewhere.
import {
    generatePublicAuditId,
    startSelfCheckConsentScanner,
    startSelfCheckDataBreachScanner,
} from "../utilities/selfCheckApi";

const RESULTS_ROUTE = "/user/self-check/results";
const SCANNERS = [
    {
        id: "consent", title: "Consent Management", icon: ShieldCheck,
        color: "#1d58d8", tint: "#edf4ff",
        description: "Check how forms collect personal data and where users see consent notices.",
        features: ["Privacy notices", "Forms and consent fields"],
    },
    {
        id: "breach", title: "PII-in-Transit", icon: ScanSearch,
        color: "#7139c5", tint: "#f5efff",
        description: "Look for personal information exposed while the application sends data.",
        features: ["Sensitive data exposure", "Data transmission safeguards"],
    },
    {
        id: "dpr", title: "Data Principal Rights", icon: FileCheck,
        color: "#007966", tint: "#e3faf4",
        description: "Find where users can exercise their rights and request help with personal data.",
        features: ["Consent withdrawal", "Grievance channels"],
    },
];

const MAX_KEYWORDS = 5;

function parseKeywords(current, input, commit = false) {
    const items = [...current];
    const parts = input.split(/[\s,]+/u);
    let draft = commit ? "" : parts.pop();
    let notice = "";
    for (const word of parts.filter(Boolean)) {
        if (items.some(k => k.toLowerCase() === word.toLowerCase())) {
            notice = "That keyword is already included.";
        } else if (word.length > 120) {
            notice = "Skipped a keyword longer than 120 characters.";
        } else if (items.length === MAX_KEYWORDS) {
            notice = "Only the first five unique keywords were kept.";
        } else {
            items.push(word);
        }
    }
    if (items.length === MAX_KEYWORDS && draft) {
        draft = "";
        notice = "Remove a keyword to add another.";
    }
    return { items, draft, notice };
}

function KeywordInput({ value, onChange }) {
    const { items, draft, notice } = value;
    const full = items.length === MAX_KEYWORDS;
    const remove = word => onChange({ items: items.filter(k => k !== word), draft, notice: "" });

    return (
        <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <label htmlFor="dpr-keywords" className="font-medium">Filter DPR results locally (optional)</label>
                <span aria-live="polite" className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-teal-800">
                    {items.length} / {MAX_KEYWORDS}
                </span>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-white p-2 focus-within:ring-2 focus-within:ring-teal-600">
                {items.map(word => (
                    <button key={word} type="button" aria-label={`Remove ${word}`}
                        onClick={() => {
                            remove(word);
                            document.getElementById("dpr-keywords")?.focus();
                        }}
                        className="inline-flex max-w-full items-center gap-2 rounded-full bg-teal-700 px-3 py-1 text-sm font-medium text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-900">
                        <span className="break-all">{word}</span>
                        <span aria-hidden="true" className="text-lg leading-none">×</span>
                    </button>
                ))}
                <input id="dpr-keywords" value={draft} readOnly={full} autoComplete="off"
                    aria-describedby="dpr-keyword-help" placeholder={full ? "Limit reached" : items.length ? "Add keyword" : "e.g. grievance"}
                    className="min-w-0 flex-1 basis-28 border-0 bg-transparent px-1 py-1 text-sm text-slate-900 outline-none"
                    onChange={e => onChange(parseKeywords(items, e.target.value))}
                    onPaste={e => {
                        e.preventDefault();
                        const el = e.currentTarget;
                        const text = draft.slice(0, el.selectionStart) + e.clipboardData.getData("text/plain") + draft.slice(el.selectionEnd);
                        onChange(parseKeywords(items, text, true));
                    }}
                    onKeyDown={e => {
                        if (e.nativeEvent.isComposing) return;
                        if ([" ", "Enter", ","].includes(e.key)) {
                            e.preventDefault();
                            onChange(parseKeywords(items, draft, true));
                        } else if (e.key === "Backspace" && !draft && items.length) {
                            e.preventDefault();
                            remove(items[items.length - 1]);
                        }
                    }}/>
            </div>
            <p id="dpr-keyword-help" role="status" className="text-xs text-teal-900">
                {notice || (full ? "Remove a keyword to add another." : "Press Space or Enter to add a keyword. Up to 5 unique words.")}
            </p>
        </div>
    );
}

export default function SelfCheckWorkspace({ dprEndpoint = DPR_ENDPOINT } = {}) {
    const [dprSingle, setDprSingle] = useState(false);
    const [keywordInput, setKeywordInput] = useState(() => parseKeywords([], ""));
    const keywords = keywordInput.items;
    const navigate = useNavigate();

    const [applicationUrl, setApplicationUrl] = useState("");
    const [selectedScanners, setSelectedScanners] = useState([]);
    const [singlePageOnly, setSinglePageOnly] = useState(false);

    const [error, setError] = useState("");
    const [showReview, setShowReview] = useState(false);

    const [isStarting, setIsStarting] = useState(false);
    const [startingMessage, setStartingMessage] = useState("");

    const [login, setLogin] = useState(null);
    const [visible, setVisible] = useState(false);
    const hasConsent = selectedScanners.includes("consent");
    const useLogin = hasConsent && login !== null;

    function clearLogin() {
        setLogin(null);
        setVisible(false);
    }

    function updateLogin(key, value) {
        setLogin(previous => ({ ...previous, [key]: value }));
        setShowReview(false);
        setError("");
    }

    const selectedCount = selectedScanners.length;

    const selectedScannerDetails = useMemo(
        () =>
            SCANNERS.filter((scanner) =>
                selectedScanners.includes(scanner.id)
            ),
        [selectedScanners]
    );

    // --------------------------------------------------
    // Scanner Selection
    // --------------------------------------------------

    const toggleScanner = (scannerId) => {
        if (isStarting) return;

        if (scannerId === "consent") clearLogin();
        setSelectedScanners((previous) =>
            previous.includes(scannerId)
                ? previous.filter((id) => id !== scannerId)
                : [...previous, scannerId]
        );

        setError("");
        setShowReview(false);
    };

    // --------------------------------------------------
    // URL Validation
    // --------------------------------------------------

    const validateConfiguration = () => {
        if (!applicationUrl.trim()) {
            return "Please enter your application URL.";
        }

        try {
            const parsedUrl = new URL(applicationUrl.trim());

            if (parsedUrl.username || parsedUrl.password) {
                return "Remove login details from the application URL.";
            }
            if (useLogin && parsedUrl.protocol !== "https:") {
                return "Use an HTTPS application URL for a signed-in consent scan.";
            }
            if (useLogin && (!login.username.trim() || !login.password)) {
                return "Enter both the application username and password, or turn off sign-in.";
            }
            if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                return "Only HTTP and HTTPS application URLs are supported.";
            }
        } catch {
            return "Enter a valid application URL, including https:// or http://.";
        }

        if (selectedCount === 0) {
            return "Please select at least one scanner to continue.";
        }

        if (selectedScanners.includes("dpr") && keywordInput.draft.length > 120) {
            return "Each DPR keyword can contain up to 120 characters.";
        }
        return null;
    };

    // --------------------------------------------------
    // Review Configuration
    // --------------------------------------------------

    const handleReview = (e) => {
        e.preventDefault();

        const validationError = validateConfiguration();

        if (validationError) {
            setError(validationError);
            setShowReview(false);
            return;
        }

        setError("");
        if (selectedScanners.includes("dpr") && keywordInput.draft) {
            setKeywordInput(parseKeywords(keywords, keywordInput.draft, true));
        }
        setVisible(false);
        setShowReview(true);
    };

    // --------------------------------------------------
    // Get Logged-in DPACOMPASS Username
    // --------------------------------------------------

    const getLoggedInUsername = () => {
        try {
            const user = JSON.parse(
                localStorage.getItem("user") || "{}"
            );


            return (
                user.username ||
                user.dpacompass_username ||
                ""
            );
        } catch {
            return "";
        }
    };

    // --------------------------------------------------
    // Start Assessment
    // --------------------------------------------------

    const handleStartAssessment = async () => {
        if (isStarting) return;

        const validationError = validateConfiguration();

        if (validationError) {
            setError(validationError);
            setShowReview(false);
            return;
        }

        setError("");
        setIsStarting(true);

        try {
            // Step 1: Get logged-in username
            const dpacompassUsername = getLoggedInUsername();

            if (selectedScanners.includes("consent") && !dpacompassUsername) {
                throw new Error(
                    "DPACOMPASS username is missing. Please sign in again."
                );
            }

            // Step 2: Generate one common Public Audit ID
            setStartingMessage("Generating Public Audit ID...");

            const publicAuditId = await generatePublicAuditId();

            if (!publicAuditId) {
                throw new Error("Unable to generate Public Audit ID.");
            }

            // Step 3: Prepare scanner execution
            const normalizedUrl = applicationUrl.trim();

            const scannerTasks = [];
            if (selectedScanners.includes("consent")) {
                scannerTasks.push({
                    key: "consent_management",
                    execute: async () => {
                        const response = await startSelfCheckConsentScanner({
                            url: normalizedUrl,
                            public_audit_id: publicAuditId,
                            dpacompass_username: dpacompassUsername,
                            ...(useLogin && {
                                username: login.username.trim(),
                                password: login.password,
                            }),
                            mode: singlePageOnly ? "selected" : "full",
                        });
                        if (!useLogin) return response;
                        // Keep echoed request data out of browser history.
                        const { audit_id, public_audit_id, task_id, job_id } = response || {};
                        return { audit_id, public_audit_id, task_id, job_id };
                    },
                });
            }

            if (selectedScanners.includes("breach")) {
                scannerTasks.push({
                    key: "data_breach",
                    execute: () =>
                        startSelfCheckDataBreachScanner({
                            url: normalizedUrl,
                            publicAuditId,
                            dpacompass_username: dpacompassUsername,
                        }),
                });
            }

            if (selectedScanners.includes("dpr")) {
                scannerTasks.push({
                    key: "dpr",
                    execute: () => startDpr(dprEndpoint, normalizedUrl, publicAuditId, dprSingle),
                });
            }

            // Step 4: Start selected scanners
            setStartingMessage("Starting selected scanners...");

            const scannerResults = await Promise.allSettled(
                scannerTasks.map((task) => task.execute())
            );

            // Step 5: Normalize scanner responses
            const scanners = {
                consent_management: {
                    selected: false,
                    status: "NOT_SELECTED",
                    audit_id: null,
                    public_audit_id: publicAuditId,
                    task_id: null,
                    start_response: null,
                    error: null,
                },

                dpr: {
                    selected: false, status: "NOT_SELECTED", audit_id: null,
                    public_audit_id: publicAuditId, scan_id: null, start_response: null, error: null,
                },
                data_breach: {
                    selected: false,
                    status: "NOT_SELECTED",
                    audit_id: null,
                    public_audit_id: publicAuditId,
                    job_id: null,
                    start_response: null,
                    error: null,
                },
            };

            scannerTasks.forEach((task, index) => {
                const result = scannerResults[index];

                if (result.status === "fulfilled") {
                    const response = result.value || {};

                    scanners[task.key] = {
                        selected: true,
                        status: task.key === "dpr" ? response.status || "QUEUED" : "RUNNING",
                        ...(task.key === "dpr" && { scan_id: response.scan_id ?? null }),
                        audit_id: response.audit_id || null,
                        public_audit_id:
                            response.public_audit_id || publicAuditId,
                        task_id: response.task_id || null,
                        job_id: response.job_id || null,
                        start_response: response,
                        error: null,
                    };
                } else {
                    scanners[task.key] = {
                        ...scanners[task.key],
                        selected: true,
                        status: "START_FAILED",
                        error: useLogin && task.key === "consent_management"
                            ? "Unable to start the signed-in consent scan."
                            : result.reason?.message ||
                            "Unable to start this scanner.",
                    };
                }
            });

            if (scannerResults.every(result => result.status === "rejected")) {
                throw new Error(scannerTasks.map(task => scanners[task.key].error).join(" "));
            }

            // Step 6: Navigate to unified results page
            const navigationState = {
                public_audit_id: publicAuditId,
                url: normalizedUrl,
                scanners,
                selected_scanners: [...selectedScanners],
                started_at: new Date().toISOString(),
            };

            if (scanners.dpr.selected && scanners.dpr.status !== "START_FAILED") {
                navigationState.dprRecord = {
                    public_audit_id: String(scanners.dpr.public_audit_id),
                    status: scanners.dpr.status,
                    url: normalizedUrl,
                    created_at: navigationState.started_at,
                    keywords,
                };
                rememberDpr(dprEndpoint, navigationState.dprRecord);
            }

            navigate(RESULTS_ROUTE, {
                state: navigationState,
            });
        } catch (err) {


            setError(
                err.message ||
                "Unable to start the assessment. Please try again."
            );

            setIsStarting(false);
            setStartingMessage("");
        }
    };

    // --------------------------------------------------
    // Reset
    // --------------------------------------------------

    const handleReset = () => {
        if (isStarting) return;

        clearLogin();
        setKeywordInput(parseKeywords([], ""));
        setDprSingle(false);
        setApplicationUrl("");
        setSelectedScanners([]);
        setSinglePageOnly(false);
        setError("");
        setShowReview(false);
        setStartingMessage("");
    };
    const allSelected = selectedCount === SCANNERS.length;
    const field = "w-full rounded-xl border border-slate-300 bg-white py-3 px-4 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500";
    const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60";
    const scope = id => (id === "dpr" ? dprSingle : singlePageOnly) ? "Single page" : "Full website";

    return (
        <div className="min-h-full bg-slate-50 px-4 py-6 text-slate-900 md:px-5">
            <form noValidate onSubmit={handleReview} className="w-full min-w-0 space-y-5">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                    Workspace <ChevronRight size={14}/> <span className="font-medium text-slate-800">Self check</span>
                </div>
                <header className="relative isolate overflow-hidden rounded-3xl bg-linear-to-r from-slate-950 via-blue-950 to-blue-700 px-6 py-5 text-white sm:px-8 sm:py-6">
                    <svg aria-hidden="true" viewBox="0 0 360 220" className="absolute right-0 top-1/2 hidden w-80 -translate-y-1/2 text-cyan-200 sm:block">
                        {[50,76,104,136,170].map(r => (
                            <circle key={r} cx="190" cy="110" r={r} fill="none" stroke="currentColor" opacity=".24"/>
                        ))}
                        <path d="M190 110L306 39A136 136 0 0 1 326 110Z" fill="currentColor" opacity=".13"/>
                        {[[114,110],[280,58],[190,186],[76,36],[324,133]].map(([x,y]) =>
                            <circle key={x} cx={x} cy={y} r="4" fill="currentColor"/>)}
                        <ShieldCheck x="159" y="79" width="62" height="62" strokeWidth={1.5}/>
                    </svg>
                    <div className="relative sm:mr-64">
                        <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-cyan-200">
                            <Layers3 size={17}/> DPACOMPASS
                        </div>
                        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Self-check assessment</h1>
                        <p className="mt-2 text-sm text-blue-100">Enter your application URL, choose your tools and review the scan.</p>
                    </div>
                </header>
                <fieldset disabled={isStarting} className="min-w-0 space-y-5">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <label htmlFor="application-url" className="font-semibold">Application URL</label>
                        <div className="relative mt-3">
                            <Globe size={19} className="absolute left-4 top-3 text-slate-500"/>
                            <input id="application-url" type="url" required placeholder="https://example.com"
                                className={field} style={{paddingLeft: 46}} value={applicationUrl}
                                onChange={e => {
                                    clearLogin();
                                    setApplicationUrl(e.target.value);
                                    setError("");
                                    setShowReview(false);
                                }}/>
                        </div>
                        <p className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                            <LockKeyhole size={14}/> Only scan applications you have permission to assess.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-xl font-bold">Assessment tools</h2>
                        <div className="flex items-center gap-4 text-sm">
                            <span aria-live="polite" className="text-slate-600">{selectedCount} of {SCANNERS.length} selected</span>
                            <button type="button" className="font-semibold text-blue-700 hover:underline"
                                onClick={() => {
                                    if (allSelected) clearLogin();
                                    setSelectedScanners(allSelected ? [] : SCANNERS.map(s => s.id));
                                    setShowReview(false);
                                    setError("");
                                }}>{allSelected ? "Clear selection" : "Select all"}</button>
                        </div>
                    </div>
                    <div className="grid gap-4 lg:grid-cols-3">
                        {SCANNERS.map(({id, title, icon: Icon, color, tint, description, features}) => {
                            const selected = selectedScanners.includes(id);
                            return (
                                <div key={id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
                                    style={selected ? {borderColor: color, boxShadow: "0 0 0 3px " + tint} : undefined}>
                                    <button type="button" aria-pressed={selected} aria-label={title}
                                        onClick={() => toggleScanner(id)}
                                        className="flex flex-1 flex-col p-5 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
                                        <span className="flex w-full items-center justify-between" style={{color}}>
                                            <span className="rounded-2xl p-3" style={{backgroundColor: tint}}><Icon size={26}/></span>
                                            <span className="flex items-center gap-3">
                                                {id === "dpr" && <span className="rounded-full px-3 py-1 text-xs font-bold" style={{backgroundColor: tint}}>DPR</span>}
                                                <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-slate-300"
                                                    style={selected ? {backgroundColor: color, borderColor: color} : undefined}>
                                                    {selected && <Check size={16} color="white"/>}
                                                </span>
                                            </span>
                                        </span>
                                        <span className="mt-4 text-lg font-bold">{title}</span>
                                        <span className="mb-5 mt-2 text-sm leading-6 text-slate-600">{description}</span>
                                        <span className="mt-auto space-y-2">
                                            {features.map(f => <span key={f} className="flex items-center gap-2 text-sm">
                                                <Check size={16} color={color}/>{f}
                                            </span>)}
                                        </span>
                                    </button>
                                    {selected && id !== "breach" && (
                                        <div className="space-y-3 p-4 text-sm" style={{backgroundColor: tint}}>
                                            <label className="flex items-center gap-2 font-medium">
                                                <input type="checkbox" style={{accentColor: color}}
                                                    checked={id === "dpr" ? dprSingle : singlePageOnly}
                                                    onChange={e => {
                                                        (id === "dpr" ? setDprSingle : setSinglePageOnly)(e.target.checked);
                                                        setShowReview(false);
                                                    }}/>
                                                Scan this page only
                                            </label>
                                            {id === "dpr" && (
                                                <KeywordInput value={keywordInput} onChange={next => {
                                                    setKeywordInput(next);
                                                    setShowReview(false);
                                                    setError("");
                                                }}/>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    {hasConsent && (
                        <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
                            <label className="flex cursor-pointer items-center gap-3">
                                <span className="rounded-xl bg-blue-50 p-3 text-blue-700"><LockKeyhole size={20}/></span>
                                <span className="flex-1">
                                    <span className="block font-semibold">Sign in for the consent scan</span>
                                    <span className="block text-sm text-slate-600">Optional · Use a test account for the target application.</span>
                                </span>
                                <input type="checkbox" checked={useLogin} className="h-5 w-5 accent-blue-600"
                                    onChange={e => {
                                        if (e.target.checked) setLogin({ username: "", password: "" });
                                        else clearLogin();
                                        setShowReview(false);
                                        setError("");
                                    }}/>
                            </label>
                            {useLogin && !showReview && (
                                <div className="mt-4 grid gap-4 md:grid-cols-2">
                                    <label className="text-sm font-medium">Application username
                                        <input required autoComplete="off" autoCapitalize="none" spellCheck={false}
                                            className={field + " mt-2"} placeholder="Username or email"
                                            value={login.username} onChange={e => updateLogin("username", e.target.value)}/>
                                    </label>
                                    <div className="text-sm font-medium">
                                        <label htmlFor="consent-password">Application password</label>
                                        <div className="relative mt-2">
                                            <input id="consent-password" required autoComplete="off"
                                                type={visible ? "text" : "password"} value={login.password}
                                                className={field} style={{paddingRight: 76}} placeholder="Enter password"
                                                onChange={e => updateLogin("password", e.target.value)}/>
                                            <button type="button" className="absolute inset-y-0 right-4 text-sm font-semibold text-blue-700"
                                                aria-label={visible ? "Hide password" : "Show password"}
                                                onClick={() => setVisible(v => !v)}>{visible ? "Hide" : "Show"}</button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>
                    )}
                    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        {showReview && (
                            <div className="mb-5 space-y-3 border-b pb-5" aria-live="polite">
                                <h2 className="text-lg font-bold">Review assessment</h2>
                                <p className="break-all text-sm text-slate-600">{applicationUrl.trim()}</p>
                                {selectedScannerDetails.map(({id,title,icon: Icon,color}) =>
                                    <div key={id} className="flex flex-wrap items-center gap-2 text-sm">
                                        <Icon color={color} size={18}/>{title}
                                        {id !== "breach" && <span className="ml-auto text-slate-600">
                                            {id === "dpr" && "Passive · "}{scope(id)}{id === "consent" && useLogin && " · Sign-in enabled"}
                                        </span>}
                                    </div>)}
                                {selectedScanners.includes("dpr") && keywords.length > 0 &&
                                    <p className="wrap-break-word text-sm">DPR result filters — {keywords.join(", ")}</p>}
                            </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <button type="button" className="flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-blue-700"
                                onClick={showReview ? () => setShowReview(false) : handleReset}>
                                <RotateCcw size={16}/>{showReview ? "Edit configuration" : "Reset"}
                            </button>
                            {showReview ?
                                <button type="button" className={primary} onClick={handleStartAssessment} aria-live="polite">
                                    {isStarting ? <><Loader2 className="animate-spin" size={18}/>{startingMessage}</> :
                                        <>Start assessment <ArrowRight size={18}/></>}
                                </button> :
                                <button type="submit" className={primary}>Review assessment <ArrowRight size={18}/></button>}
                        </div>
                    </section>
                </fieldset>
            </form>
        </div>
    );
}
