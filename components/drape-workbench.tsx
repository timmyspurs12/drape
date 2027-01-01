"use client";

import Image from "next/image";
import ComparisonInspector from "./comparison-inspector";
import { useEffect, useMemo, useRef, useState } from "react";

type UploadKind = "person" | "garment";
type ApiState = "checking" | "waiting-for-credentials" | "configured";
type Notice = { kind: "info" | "error" | "success"; text: string } | null;

const MAX_BROWSER_EDGE = 1800;
const MAX_BROWSER_BYTES = 1_850_000;
const PENDING_REQUEST_STORAGE_KEY = "drape-pending-try-on";

type PendingTryOnRequest = { key: string; fingerprint: string; title: string };

async function buildRequestFingerprint(
  person: File,
  garment: File,
  title: string,
): Promise<string> {
  const [personDigest, garmentDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", await person.arrayBuffer()),
    crypto.subtle.digest("SHA-256", await garment.arrayBuffer()),
  ]);
  const hexOf = (digest: ArrayBuffer) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const identity = JSON.stringify({
    person: hexOf(personDigest),
    garment: hexOf(garmentDigest),
    title: title.trim(),
  });
  return hexOf(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
}

function parsePendingTryOnRequest(value: string | null): PendingTryOnRequest | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<PendingTryOnRequest>;
    if (
      typeof parsed.key === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(parsed.key) &&
      typeof parsed.fingerprint === "string" && /^[a-f0-9]{64}$/.test(parsed.fingerprint) &&
      typeof parsed.title === "string" && parsed.title.length <= 120
    ) {
      return { key: parsed.key, fingerprint: parsed.fingerprint, title: parsed.title };
    }
  } catch { /* Ignore malformed session state. */ }
  return null;
}

async function compressForUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (typeof createImageBitmap !== "function") {
    if (file.size <= MAX_BROWSER_BYTES) return file;
    throw new Error("This browser cannot compress the image. Choose a smaller photo or use a supported browser.");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_BROWSER_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not prepare the image. Try another image.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("The image could not be compressed."))),
      "image/jpeg",
      0.84,
    );
  });
  if (blob.size > MAX_BROWSER_BYTES) {
    throw new Error("This image is still too large. Choose a smaller photo or crop it first.");
  }
  const safeName = file.name.replace(/\.[^.]+$/, "") || "photo";
  return new File([blob], `${safeName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

function ArrowIcon({ diagonal = false }: { diagonal?: boolean }) {
  return diagonal ? (
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 15 15 5M6 5h9v9" /></svg>
  ) : (
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10h12m-5-5 5 5-5 5" /></svg>
  );
}

function UploadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L7.8 8.2M12 4l4.2 4.2M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3" /></svg>;
}

function PersonIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="3.2" /><path d="M5.5 20c.4-4 2.6-6 6.5-6s6.1 2 6.5 6" /></svg>;
}

function GarmentIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 4 2 4-2 4 3-2.2 4-2.1-1.2V20H8.3V9.8L6.2 11 4 7z" /><path d="M9 4.5c.3 1.4 1.3 2.2 3 2.2s2.7-.8 3-2.2" /></svg>;
}

function LockIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
}

function UploadCard({
  kind,
  file,
  preview,
  busy,
  onFile,
  onClear,
  onError,
}: {
  kind: UploadKind;
  file: File | null;
  preview: string | null;
  busy: boolean;
  onFile: (file: File) => void;
  onClear: () => void;
  onError: (message: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const inputId = `asset-${kind}`;
  const isPerson = kind === "person";

  async function accept(fileToAccept: File) {
    setPreparing(true);
    try {
      onFile(await compressForUpload(fileToAccept));
    } catch (error) {
      onError(error instanceof Error ? error.message : "The image could not be prepared.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <article className={`asset-card${file ? " has-file" : ""}${dragging ? " is-dragging" : ""}`}>
      <div className="asset-card-head">
        <div className="asset-kind-icon">{isPerson ? <PersonIcon /> : <GarmentIcon />}</div>
        <div className="asset-kind-copy">
          <h3>{isPerson ? "Your photo" : "Garment photo"}</h3>
          <p>{isPerson ? "One adult · full-length works best" : "One garment · listing, hanger or flat-lay"}</p>
        </div>
        <span className={`asset-state${file ? " is-ready" : ""}`}><i />{file ? "Ready" : "Required"}</span>
      </div>

      {!file ? (
        <label
          className="asset-drop"
          htmlFor={inputId}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (busy || preparing) return;
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) void accept(dropped);
          }}
        >
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            capture={isPerson ? "user" : undefined}
            disabled={busy || preparing}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) void accept(chosen);
              event.currentTarget.value = "";
            }}
          />
          <span className="asset-upload-mark"><UploadIcon /></span>
          <span className="asset-drop-main">{preparing ? "Preparing image…" : "Drop image or browse"}</span>
          <span className="asset-drop-sub">JPG, PNG, WebP or AVIF <b>—</b> Max 2 MB after compression</span>
          <span className="asset-drop-corner" aria-hidden="true" />
        </label>
      ) : (
        <div className="asset-file">
          {preview ? <Image src={preview} alt={isPerson ? "Selected person photo" : "Selected garment photo"} width={320} height={420} unoptimized /> : <div className="asset-file-fallback">{isPerson ? <PersonIcon /> : <GarmentIcon />}</div>}
          <div className="asset-file-info">
            <strong title={file.name}>{file.name}</strong>
            <span>{(file.size / 1024).toFixed(0)} KB · compressed and ready</span>
            <span className="asset-file-ready"><i /> Image selected</span>
          </div>
          <button className="asset-remove" type="button" onClick={onClear} disabled={busy} aria-label={`Remove ${isPerson ? "person" : "garment"} photo`}>×</button>
        </div>
      )}
    </article>
  );
}

export default function DrapeWorkbench() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [garmentFile, setGarmentFile] = useState<File | null>(null);
  const [personPreview, setPersonPreview] = useState<string | null>(null);
  const [garmentPreview, setGarmentPreview] = useState<string | null>(null);
  const [garmentTitle, setGarmentTitle] = useState("");
  const [consent, setConsent] = useState(false);
  const [apiState, setApiState] = useState<ApiState>("checking");
  const [notice, setNotice] = useState<Notice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeView, setActiveView] = useState<"compare" | "change">("compare");
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [requestUnconfirmed, setRequestUnconfirmed] = useState(false);
  const pendingRequestRef = useRef<PendingTryOnRequest | null>(null);
  const objectUrls = useRef<string[]>([]);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("drape-theme");
    if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.drapeTheme = theme;
  }, [theme]);

  useEffect(() => {
    let active = true;
    try {
      const savedJobId = window.sessionStorage.getItem("drape-active-job");
      if (savedJobId) {
        setActiveJobId(savedJobId);
        window.sessionStorage.removeItem(PENDING_REQUEST_STORAGE_KEY);
      } else {
        const pending = parsePendingTryOnRequest(
          window.sessionStorage.getItem(PENDING_REQUEST_STORAGE_KEY),
        );
        if (pending) {
          pendingRequestRef.current = pending;
          setGarmentTitle(pending.title);
          setRequestUnconfirmed(true);
        }
      }
    } catch { /* Session storage is optional. */ }
    fetch("/api/status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { state?: string }) => {
        if (active) setApiState(data.state === "configured" ? "configured" : "waiting-for-credentials");
      })
      .catch(() => { if (active) setApiState("waiting-for-credentials"); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    for (const url of objectUrls.current) URL.revokeObjectURL(url);
  }, []);

  const uploadedCount = Number(Boolean(personFile)) + Number(Boolean(garmentFile));
  const readyToSubmit = useMemo(
    () => Boolean((activeJobId || (personFile && garmentFile && consent)) && !submitting),
    [activeJobId, personFile, garmentFile, consent, submitting],
  );

  function clearPendingRequest() {
    pendingRequestRef.current = null;
    try {
      window.sessionStorage.removeItem(PENDING_REQUEST_STORAGE_KEY);
    } catch { /* Session storage is optional. */ }
  }

  function setUpload(kind: UploadKind, file: File) {
    setResultUrl(null);
    setActiveJobId(null);
    setConsent(false);
    setRequestUnconfirmed(Boolean(pendingRequestRef.current));
    try {
      window.sessionStorage.removeItem("drape-active-job");
    } catch { /* Storage is optional. */ }
    const preview = URL.createObjectURL(file);
    objectUrls.current.push(preview);
    if (kind === "person") {
      if (personPreview) URL.revokeObjectURL(personPreview);
      setPersonFile(file);
      setPersonPreview(preview);
    } else {
      if (garmentPreview) URL.revokeObjectURL(garmentPreview);
      setGarmentFile(file);
      setGarmentPreview(preview);
    }
    setNotice(null);
  }

  function clearUpload(kind: UploadKind) {
    setResultUrl(null);
    setActiveJobId(null);
    setConsent(false);
    setRequestUnconfirmed(Boolean(pendingRequestRef.current));
    try {
      window.sessionStorage.removeItem("drape-active-job");
    } catch { /* Storage is optional. */ }
    if (kind === "person") {
      if (personPreview) URL.revokeObjectURL(personPreview);
      setPersonFile(null);
      setPersonPreview(null);
    } else {
      if (garmentPreview) URL.revokeObjectURL(garmentPreview);
      setGarmentFile(null);
      setGarmentPreview(null);
    }
  }

  function resetStudio() {
    if (personPreview) URL.revokeObjectURL(personPreview);
    if (garmentPreview) URL.revokeObjectURL(garmentPreview);
    setPersonFile(null);
    setGarmentFile(null);
    setPersonPreview(null);
    setGarmentPreview(null);
    setGarmentTitle("");
    setConsent(false);
    setNotice(null);
    setActiveView("compare");
    setResultUrl(null);
    setActiveJobId(null);
    setRequestUnconfirmed(false);
    clearPendingRequest();
    try {
      window.sessionStorage.removeItem("drape-active-job");
    } catch { /* Storage is optional. */ }
  }

  async function handleTryOn() {
    if (submitting || (!activeJobId && (!personFile || !garmentFile || !consent))) return;
    setSubmitting(true);
    setNotice({ kind: "info", text: activeJobId ? "Checking the existing Clothsy job. No new try-on will be started." : "Preparing and securely uploading both photos to Clothsy…" });

    const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

    try {
      let jobId = activeJobId;
      if (!jobId) {
        if (!personFile || !garmentFile || !consent) return;
        setResultUrl(null);
        const fingerprint = await buildRequestFingerprint(personFile, garmentFile, garmentTitle);
        const pendingRequest = pendingRequestRef.current;
        if (pendingRequest && pendingRequest.fingerprint !== fingerprint) {
          throw new Error(
            "A previous try-on has an unconfirmed outcome. Re-select the exact same person and garment photos to retry it safely; DRAPE will reuse the original idempotency key and avoid starting a duplicate charge."
          );
        }
        const requestKey = pendingRequest?.key ?? crypto.randomUUID().replace(/-/g, "");
        const pending: PendingTryOnRequest = { key: requestKey, fingerprint, title: garmentTitle.trim() };
        pendingRequestRef.current = pending;
        try {
          window.sessionStorage.setItem(PENDING_REQUEST_STORAGE_KEY, JSON.stringify(pending));
        } catch { /* In-memory idempotency remains available if storage is blocked. */ }
        setRequestUnconfirmed(true);
        const form = new FormData();
        form.set("personPhoto", personFile);
        form.set("garmentPhoto", garmentFile);
        form.set("garmentTitle", garmentTitle.trim());
        form.set("consent", "true");

        const response = await fetch("/api/try-on", {
          method: "POST",
          headers: { "Idempotency-Key": requestKey },
          body: form,
        });
        const started = await response.json().catch(() => ({})) as { code?: string; message?: string; jobId?: string };
        if (!response.ok) {
          if (response.status < 500) {
            clearPendingRequest();
            setRequestUnconfirmed(false);
          }
          setNotice({
            kind: response.status >= 500 ? "info" : "error",
            text: started.message ?? "Clothsy could not start this try-on. Please try again.",
          });
          return;
        }
        if (!started.jobId) {
          // Keep the same idempotency key: the provider may have started the job
          // even if DRAPE could not read the returned job reference.
          throw new Error("Clothsy accepted the request but DRAPE did not receive its job ID. Retry safely; the same idempotency key will be reused.");
        }
        jobId = started.jobId;
        setActiveJobId(jobId);
        try { window.sessionStorage.setItem("drape-active-job", jobId); } catch { /* Storage is optional. */ }
        clearPendingRequest();
        setRequestUnconfirmed(false);
        setNotice({ kind: "info", text: "Clothsy is generating your preview. This usually takes under 30 seconds." });
      }

      const deadline = Date.now() + 180_000;
      let transientFailures = 0;
      while (Date.now() < deadline) {
        await pause(2500);
        let response: Response;
        try {
          response = await fetch(`/api/try-on/${encodeURIComponent(jobId)}`, { cache: "no-store" });
        } catch {
          transientFailures += 1;
          if (transientFailures >= 4) throw new Error("DRAPE temporarily lost the status connection. Your existing job has not been replaced; click Check try-on status to continue polling it.");
          continue;
        }

        const status = await response.json().catch(() => ({})) as {
          ok?: boolean; status?: "pending" | "success" | "failed"; resultUrl?: string | null; message?: string;
        };
        if (!response.ok) {
          if (response.status === 404) {
            setActiveJobId(null);
            try { window.sessionStorage.removeItem("drape-active-job"); } catch { /* Storage is optional. */ }
            throw new Error("Clothsy could not find this try-on job. Start a new try-on with the selected photos.");
          }
          if (response.status === 429 || response.status === 503 || response.status === 504) {
            transientFailures += 1;
            if (transientFailures < 4) continue;
          }
          throw new Error(status.message ?? "DRAPE could not check the status of this try-on. Click Check try-on status to retry.");
        }
        transientFailures = 0;

        if (status.status === "success" && status.resultUrl) {
          setResultUrl(status.resultUrl);
          setActiveJobId(null);
          try { window.sessionStorage.removeItem("drape-active-job"); } catch { /* Storage is optional. */ }
          setNotice({ kind: "success", text: "Your Clothsy AI try-on is ready. The generated result is available for 24 hours." });
          return;
        }
        if (status.status === "failed") {
          setActiveJobId(null);
          try { window.sessionStorage.removeItem("drape-active-job"); } catch { /* Storage is optional. */ }
          clearPendingRequest();
          setRequestUnconfirmed(false);
          setNotice({ kind: "error", text: status.message ?? "The try-on did not finish. Clothsy reports that the credit has been returned." });
          return;
        }
        setNotice({ kind: "info", text: "Clothsy is still generating your preview…" });
      }

      setNotice({ kind: "info", text: "This is taking longer than expected. Your existing Clothsy job is still available; click Check try-on status to continue without starting another try-on." });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "The try-on could not be completed. Please retry." });
    } finally {
      setSubmitting(false);
    }
  }

  const apiLabel = apiState === "checking"
    ? "Checking provider"
    : apiState === "configured"
      ? "Clothsy credentials configured"
      : "Waiting for credentials";

  return (
    <main className="studio-shell" id="top" data-theme={theme}>
      <div className="hero-frame">
      <section className="hero-shell" aria-labelledby="hero-title">
        <header className="topbar">
          <a className="brand-lockup" href="#top" aria-label="DRAPE home">
            <span className="brand-symbol" aria-hidden="true"><i /><i /><i /></span>
            <span className="brand-name">drape<span>.</span></span>
          </a>
          <nav className="top-nav" aria-label="Main navigation">
            <a className="top-nav-active" href="#how-it-works">The idea</a>
            <a href="#studio">Studio</a>
            <a href="#integrity">Our promise</a>
          </nav>
          <div className="topbar-actions">
            <span className={`provider-status provider-${apiState}`}><i />{apiLabel}</span>
            <button
              className="theme-toggle"
              type="button"
              onClick={() => {
                const nextTheme = theme === "light" ? "dark" : "light";
                window.localStorage.setItem("drape-theme", nextTheme);
                setTheme(nextTheme);
              }}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              aria-pressed={theme === "dark"}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            >
              {theme === "light" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.4 8.4 0 0 1 8.9 3.8 8.8 8.8 0 1 0 20.2 15.1Z" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
              )}
              <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
            </button>
            <a className="nav-cta" href="#studio">Get started <ArrowIcon /></a>
          </div>
        </header>

        <div className="hero-copy-wrap">
          <div className="hero-headline-block">
            <p className="hero-overline"><span className="hero-live-dot" /> A NEW WAY TO LOOK AT PRE-LOVED FASHION</p>
            <h1 id="hero-title">See the piece.<br /><em>Before it’s yours.</em></h1>
          </div>
          <div className="hero-side-copy">
            <p>Second-hand listings rarely show the whole story. Bring your photo and the seller’s garment image together to create a real AI try-on preview.</p>
            <a href="#studio" className="hero-cta">Create a try-on <ArrowIcon /></a>
            <div className="hero-footnote"><span>VISUAL TRY-ON</span><i /><span>NOT A FIT PREDICTION</span></div>
          </div>
        </div>

        <div className="hero-art-wrap" aria-label="Fashion garment studies">
          <div className="hero-garment-cards">
            <a className="hero-garment-card hero-garment-card-left" href="#studio" aria-label="Explore the studio — charcoal wool coat">
              <Image
                src="/images/drape-coat-study.webp"
                alt="Charcoal wool double-breasted overcoat on a hanger"
                fill
                priority
                quality={94}
                sizes="(max-width: 620px) 36vw, (max-width: 1120px) 30vw, 285px"
              />
              <span className="hero-garment-card-meta"><small>OUTERWEAR / 01</small><strong>Charcoal wool coat</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
            <a className="hero-garment-card hero-garment-card-center" href="#studio" aria-label="Explore the studio — cobalt utility jacket">
              <Image
                src="/images/drape-cobalt-jacket.webp"
                alt="Cobalt blue wool utility jacket on a dress form"
                fill
                priority
                quality={94}
                sizes="(max-width: 620px) 40vw, (max-width: 1120px) 34vw, 330px"
              />
              <span className="hero-garment-card-meta"><small>FEATURED PIECE / 02</small><strong>Cobalt utility jacket</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
            <a className="hero-garment-card hero-garment-card-right" href="#studio" aria-label="Explore the studio — silver shirt and denim">
              <Image
                src="/images/drape-silver-shirt-denim.webp"
                alt="Silver satin shirt with dark indigo denim"
                fill
                quality={94}
                sizes="(max-width: 620px) 36vw, (max-width: 1120px) 30vw, 285px"
              />
              <span className="hero-garment-card-meta"><small>SHIRTING / 03</small><strong>Silver satin and denim</strong></span>
              <span className="hero-garment-card-mark" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
        <div className="hero-image-credit"><span>DRAPE / A SECOND LOOK</span><span>GARMENT STUDY — 001</span></div>
      </section>
      <a className="scroll-medallion" href="#how-it-works" aria-label="Explore how DRAPE works">
        <span>EXPLORE DRAPE</span><b>↓</b>
      </a>
      </div>

      <div className="page-wrap">
        <section className="feature-section" id="how-it-works" aria-labelledby="feature-title">
          <div className="feature-copy">
            <h2 id="feature-title">A better look at the pieces you find.</h2>
            <p>Not every great find is photographed on a model. DRAPE is made for the hanger shots, flat-lays and quick listing photos that make second-hand shopping feel uncertain.</p>
            <a href="#studio" className="light-cta">Explore the studio <ArrowIcon /></a>
          </div>
          <div className="feature-grid">
            <article className="feature-card feature-card-photo">
              <Image src="/images/drape-editorial-hero.webp" alt="Fashion editorial portrait in a sculptural charcoal coat" fill sizes="(max-width: 720px) 100vw, 420px" />
              <div className="feature-photo-overlay" />
              <div className="feature-card-copy feature-card-copy-light"><span>YOUR PHOTO</span><h3>Start with a view of you.</h3></div>
              <span className="feature-corner-mark">01</span>
            </article>
            <article className="feature-card feature-card-soft">
              <div className="feature-garment-mark" aria-hidden="true"><span className="garment-line garment-line-one" /><span className="garment-line garment-line-two" /><span className="garment-line garment-line-three" /></div>
              <div className="feature-card-copy"><span>THE LISTING</span><h3>Use the photo the seller posted.</h3><p>Flat-lay, hanger or product shot.</p></div>
            </article>
            <article className="feature-card feature-card-dark">
              <div className="feature-orbit-mark" aria-hidden="true"><i /><i /><i /></div>
              <div className="feature-card-copy feature-card-copy-light"><span>AI TRY-ON</span><h3>See the garment on you.</h3><p>One genuine provider-generated preview.</p></div>
              <span className="feature-corner-mark">02</span>
            </article>
            <article className="feature-card feature-card-soft feature-card-plain">
              <div className="feature-check-mark" aria-hidden="true">↗</div>
              <div className="feature-card-copy"><span>HONEST BY DESIGN</span><h3>Visual context, not fit advice.</h3><p>No invented measurements or size promises.</p></div>
            </article>
          </div>
        </section>

        <section className="principles-section" id="integrity" aria-labelledby="principles-title">
          <div className="principles-heading">
            <h2 id="principles-title">More context.<br /><em>Less guesswork.</em></h2>
            <p>DRAPE helps you picture a piece on you. It does not claim to know how a garment will physically fit.</p>
          </div>
          <div className="principle-rail">
            <div><strong>02</strong><span>source photographs</span><p>You + the listing.</p></div>
            <div><strong>01</strong><span>AI try-on preview</span><p>Generated from your two photos.</p></div>
            <div><strong>0</strong><span>fit predictions</span><p>We keep the limit clear.</p></div>
          </div>
        </section>

        <section className="studio-section" id="studio" aria-labelledby="studio-title">
          <div className="studio-intro">
            <div>
              <p className="studio-kicker">THE DRAPE STUDIO</p>
              <h2 id="studio-title">Create your try-on<span>.</span></h2>
              <p>Two photographs in. One genuine AI-generated preview to inspect.</p>
            </div>
            <div className="studio-intro-actions">
              <div className="studio-progress" aria-label={`${uploadedCount} of 2 source photos selected`}>
                <div className="progress-copy"><span>Source images</span><strong>{uploadedCount}<small> / 2</small></strong></div>
                <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={2} aria-valuenow={uploadedCount} aria-label="Source images added"><span style={{ width: `${uploadedCount * 50}%` }} /></div>
                <span className="progress-hint">{uploadedCount === 2 ? "Both sources added" : `${2 - uploadedCount} more ${2 - uploadedCount === 1 ? "image" : "images"} to add`}</span>
              </div>
              <button className="reset-button" type="button" onClick={resetStudio} disabled={submitting || Boolean(activeJobId) || requestUnconfirmed}>Reset studio <span>↺</span></button>
            </div>
          </div>

          <div className="workspace-layout">
            <section className="source-panel panel" aria-labelledby="source-title">
              <div className="panel-heading">
                <div><span className="panel-kicker">YOUR INPUTS</span><h3 id="source-title">Source images</h3></div>
                <span className="panel-count">{uploadedCount.toString().padStart(2, "0")} / 02</span>
              </div>

              <div className="upload-stack">
                <UploadCard kind="person" file={personFile} preview={personPreview} busy={submitting || Boolean(activeJobId)} onFile={(file) => setUpload("person", file)} onClear={() => clearUpload("person")} onError={(text) => setNotice({ kind: "error", text })} />
                <UploadCard kind="garment" file={garmentFile} preview={garmentPreview} busy={submitting || Boolean(activeJobId)} onFile={(file) => setUpload("garment", file)} onClear={() => clearUpload("garment")} onError={(text) => setNotice({ kind: "error", text })} />
              </div>

              <div className="form-divider" />
              <div className="field-block">
                <label htmlFor="garment-title">Name this piece <span>OPTIONAL</span></label>
                <input id="garment-title" type="text" value={garmentTitle} disabled={submitting || Boolean(activeJobId) || requestUnconfirmed} onChange={(event) => setGarmentTitle(event.target.value)} placeholder="e.g. Vintage leather jacket" maxLength={120} />
              </div>

              <div className="consent-row">
                <label className="consent-control">
                  <input type="checkbox" checked={consent} disabled={submitting || Boolean(activeJobId)} onChange={(event) => setConsent(event.target.checked)} />
                  <span className="checkmark" aria-hidden="true" />
                  <span>I confirm the person pictured is 18 or older and has agreed to this try-on. I have the right to use the garment image. I understand both photos and the generated result are sent to Clothsy AI and retained for 90 days for quality checks and AI training/improvement. I understand the generated result has a temporary link that anyone with the link can open for 24 hours.</span>
                </label>
                <p><LockIcon /> Images are uploaded to Clothsy only after you submit. <a href="https://clothsyai.fabricvton.com/photos-and-ai" target="_blank" rel="noreferrer">Read Clothsy’s photo policy</a>.</p>
              </div>

              <button className="primary-action" type="button" disabled={!readyToSubmit} onClick={handleTryOn}>
                <span>{submitting ? "Generating preview…" : activeJobId ? "Check try-on status" : requestUnconfirmed ? "Retry same request" : "Generate AI try-on"}</span>
                {!submitting ? <ArrowIcon /> : <span className="button-loader" aria-hidden="true" />}
              </button>
              <p className="action-caption">Each successful try-on uses one Clothsy credit. Failed runs are refunded. No physical-fit prediction.</p>
              {notice && (
                <div className={`notice notice-${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
                  <span className="notice-icon" aria-hidden="true">{notice.kind === "error" ? "!" : notice.kind === "success" ? "✓" : "i"}</span>
                  <p>{notice.text}</p>
                  <button type="button" aria-label="Dismiss notice" onClick={() => setNotice(null)}>×</button>
                </div>
              )}
            </section>

            <section className="canvas-panel panel" aria-labelledby="canvas-title">
              <div className="canvas-panel-heading">
                <div><span className="panel-kicker">THE PREVIEW</span><h3 id="canvas-title">Try-on preview</h3></div>
                <div className="canvas-controls" role="group" aria-label="Preview mode">
                  <button type="button" className={activeView === "compare" ? "active" : ""} onClick={() => setActiveView("compare")}>Result</button>
                  <button type="button" className={activeView === "change" ? "active" : ""} onClick={() => setActiveView("change")}>Inspect details</button>
                </div>
              </div>

              <ComparisonInspector
                view={activeView}
                resultUrl={resultUrl}
                sourceGarmentPreview={garmentPreview}
              />

              <div className="canvas-bottomline"><span><i /> Preview engine: {apiState === "checking" ? "checking" : apiState === "configured" ? "credentials configured" : "waiting for credentials"}</span><span>AI PREVIEW ≠ FIT PREDICTION</span></div>
              <div className="integrity-card">
                <span className="integrity-symbol">↗</span>
                <div><strong>AI visual preview, not fit prediction.</strong><p>Clothsy generates an image of the person wearing the garment. It is not a size measurement, garment-accuracy score or guarantee of physical fit.</p></div>
                <span className="integrity-status">{resultUrl ? "Result ready" : apiState === "configured" ? "Credentials configured" : "Awaiting credentials"}</span>
              </div>
            </section>
          </div>
        </section>

        <section className="method-strip" aria-label="How to use DRAPE">
          <div><span>01</span><strong>Bring the listing</strong><p>Use the photos the seller actually posted.</p></div>
          <div><span>02</span><strong>Generate a preview</strong><p>Clothsy creates one real AI try-on image.</p></div>
          <div><span>03</span><strong>Decide with context</strong><p>Use the preview as visual reference, not fit advice.</p></div>
        </section>

        <footer className="app-footer"><a href="#top">drape<span>.</span></a><span>Made for a better second look at pre-loved fashion.</span><span>© 2026 DRAPE</span></footer>
      </div>
    </main>
  );
}
