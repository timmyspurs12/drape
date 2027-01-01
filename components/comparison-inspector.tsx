"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

export type NormalizedRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type PanPoint = { x: number; y: number };
type PointerAction =
  | { kind: "select"; start: PanPoint }
  | { kind: "pan"; start: PanPoint; origin: PanPoint }
  | null;

type InspectorProps = {
  view: "compare" | "change";
  resultUrl: string | null;
  sourceGarmentPreview: string | null;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function Icon({ name }: { name: "plus" | "minus" | "fit" | "move" | "crop" }) {
  const paths = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    minus: <path d="M5 12h14" />,
    fit: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 4v4H4m16 4h-4v4" /></>,
    move: <><path d="M12 3v18M3 12h18" /><path d="m8 7 4-4 4 4m-8 10 4 4 4-4M7 8l-4 4 4 4m10-8 4 4-4 4" /></>,
    crop: <><path d="M7 3v14a2 2 0 0 0 2 2h12M3 7h14a2 2 0 0 1 2 2v12" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

function ImageRegionInspector({
  src,
  label,
  onRegionChange,
}: {
  src: string;
  label: string;
  onRegionChange: (region: NormalizedRegion | null) => void;
}) {
  const pointerAction = useRef<PointerAction>(null);
  const [aspectRatio, setAspectRatio] = useState(0.78);
  const [tool, setTool] = useState<"select" | "pan">("select");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<PanPoint>({ x: 0, y: 0 });
  const [region, setRegion] = useState<NormalizedRegion | null>(null);

  const reportRegion = useCallback((nextRegion: NormalizedRegion | null) => {
    onRegionChange(nextRegion);
  }, [onRegionChange]);

  useEffect(() => {
    setRegion(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    reportRegion(null);
  }, [src, reportRegion]);

  function pointFromEvent(event: ReactPointerEvent<HTMLDivElement>): PanPoint {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (tool === "select") {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      const start = pointFromEvent(event);
      pointerAction.current = { kind: "select", start };
      setRegion({ x: start.x, y: start.y, width: 0, height: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (zoom > 1) {
      pointerAction.current = { kind: "pan", start: { x: event.clientX, y: event.clientY }, origin: pan };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const action = pointerAction.current;
    if (!action) return;
    if (action.kind === "select") {
      const current = pointFromEvent(event);
      const x = Math.min(action.start.x, current.x);
      const y = Math.min(action.start.y, current.y);
      setRegion({
        x,
        y,
        width: Math.abs(current.x - action.start.x),
        height: Math.abs(current.y - action.start.y),
      });
      return;
    }
    setPan({
      x: action.origin.x + event.clientX - action.start.x,
      y: action.origin.y + event.clientY - action.start.y,
    });
  }

  function finishPointer() {
    const action = pointerAction.current;
    pointerAction.current = null;
    if (action?.kind !== "select") return;
    if (!region || region.width < 0.035 || region.height < 0.035) {
      setRegion(null);
      reportRegion(null);
      return;
    }
    const bounded = {
      x: clamp(region.x, 0, 1),
      y: clamp(region.y, 0, 1),
      width: clamp(region.width, 0, 1 - region.x),
      height: clamp(region.height, 0, 1 - region.y),
    };
    setRegion(bounded);
    reportRegion(bounded);
  }

  function chooseTool(next: "select" | "pan") {
    setTool(next);
    if (next === "select") {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }

  const cropPositionX = region ? (region.x / Math.max(0.001, 1 - region.width)) * 100 : 50;
  const cropPositionY = region ? (region.y / Math.max(0.001, 1 - region.height)) * 100 : 50;

  return (
    <div className="ci-inspector">
      <div className="ci-inspector-heading">
        <div>
          <span className="ci-eyebrow">GARMENT REGION</span>
          <h4>{label}</h4>
        </div>
        <span className="ci-inspector-state">{region ? "Region selected" : "Manual inspection"}</span>
      </div>
      <div className="ci-inspector-toolbar" role="toolbar" aria-label="Image inspection tools">
        <div className="ci-tool-group">
          <button type="button" className={tool === "select" ? "is-active" : ""} onClick={() => chooseTool("select")} aria-pressed={tool === "select"}>
            <Icon name="crop" /> Select region
          </button>
          <button type="button" className={tool === "pan" ? "is-active" : ""} onClick={() => chooseTool("pan")} aria-pressed={tool === "pan"}>
            <Icon name="move" /> Pan image
          </button>
        </div>
        <div className="ci-zoom-group">
          <button type="button" onClick={() => setZoom((value) => clamp(Number((value - 0.25).toFixed(2)), 1, 3))} disabled={zoom <= 1} aria-label="Zoom out"><Icon name="minus" /></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((value) => clamp(Number((value + 0.25).toFixed(2)), 1, 3))} disabled={zoom >= 3} aria-label="Zoom in"><Icon name="plus" /></button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} aria-label="Fit image"><Icon name="fit" /></button>
        </div>
      </div>
      <div
        className={`ci-region-stage ci-tool-${tool}${zoom > 1 && tool === "pan" ? " is-zoomed" : ""}`}
        style={{ aspectRatio: String(aspectRatio) }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        role="group"
        aria-label="Garment image. Drag to select a region or use pan mode to move the zoomed image."
      >
        <div className="ci-region-content" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <Image
            src={src}
            alt={`Inspection image: ${label}`}
            fill
            unoptimized
            sizes="(max-width: 900px) 90vw, 520px"
            onLoad={(event) => {
              const image = event.currentTarget;
              if (image.naturalWidth && image.naturalHeight) setAspectRatio(image.naturalWidth / image.naturalHeight);
            }}
          />
          {region && (
            <div className="ci-region-selection" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }}>
              <span>SELECTED REGION</span>
              <i /><i /><i /><i />
            </div>
          )}
        </div>
        {!region && <span className="ci-stage-hint">{tool === "select" ? "Drag across the garment to mark an area" : "Zoom in, then drag to move the image"}</span>}
      </div>
      <div className="ci-region-footer">
        {region ? (
          <>
            <div className="ci-crop-preview" style={{ backgroundImage: `url("${src}")`, backgroundSize: `${100 / region.width}% ${100 / region.height}%`, backgroundPosition: `${cropPositionX}% ${cropPositionY}%` }} aria-label="Selected garment region crop preview" />
            <div className="ci-region-readout">
              <strong>Selection ready</strong>
              <span>{Math.round(region.width * 100)}% × {Math.round(region.height * 100)}% of image</span>
              <button type="button" onClick={() => { setRegion(null); reportRegion(null); }}>Clear selection</button>
            </div>
          </>
        ) : (
          <p>Select a region to inspect a detail crop. This is a manual selection, not automatic garment segmentation.</p>
        )}
      </div>
    </div>
  );
}

function ActualRenderFrame({ src, zoom, pan, onPanStart, onPanMove, onPanEnd }: {
  src: string;
  zoom: number;
  pan: PanPoint;
  onPanStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPanMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPanEnd: () => void;
}) {
  return (
    <div className="ci-actual-render-frame" onPointerDown={onPanStart} onPointerMove={onPanMove} onPointerUp={onPanEnd} onPointerCancel={onPanEnd}>
      <div className="ci-actual-render-transform" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <Image src={src} alt="AI-generated Clothsy virtual try-on result" fill unoptimized sizes="(max-width: 900px) 90vw, 760px" />
      </div>
      <span className="ci-pan-hint">{zoom > 1 ? "DRAG TO PAN" : "ZOOM TO INSPECT"}</span>
    </div>
  );
}

export default function ComparisonInspector({ view, resultUrl, sourceGarmentPreview }: InspectorProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<PanPoint>({ x: 0, y: 0 });
  const panPointer = useRef<{ id: number; x: number; y: number; origin: PanPoint } | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<NormalizedRegion | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedRegion(null);
  }, [resultUrl]);

  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (zoom <= 1 || (event.target as HTMLElement).closest("input, button, label")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: pan };
  }

  function movePan(event: ReactPointerEvent<HTMLDivElement>) {
    const start = panPointer.current;
    if (!start || start.id !== event.pointerId) return;
    setPan({ x: start.origin.x + event.clientX - start.x, y: start.origin.y + event.clientY - start.y });
  }

  function endPan() {
    panPointer.current = null;
  }

  function changeZoom(delta: number) {
    setZoom((value) => clamp(Number((value + delta).toFixed(2)), 1, 3));
    if (zoom + delta <= 1) setPan({ x: 0, y: 0 });
  }

  if (view === "compare") {
    return (
      <div className="ci-workspace">
        <div className="ci-toolbar">
          <div className="ci-mode-switch" aria-label="Result view">
            <span className="is-active">AI try-on result</span>
          </div>
          <div className="ci-zoom-tools" aria-label="Result zoom controls">
            <button type="button" onClick={() => changeZoom(-0.25)} disabled={!resultUrl || zoom <= 1} aria-label="Zoom out"><Icon name="minus" /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => changeZoom(0.25)} disabled={!resultUrl || zoom >= 3} aria-label="Zoom in"><Icon name="plus" /></button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} disabled={!resultUrl} aria-label="Fit image"><Icon name="fit" /></button>
          </div>
        </div>

        {resultUrl ? (
          <div className="ci-side-grid">
            <article className="ci-render-card" style={{ gridColumn: "1 / -1", width: "100%" }}>
              <div className="ci-render-head">
                <span className="ci-render-letter">AI</span>
                <div><h4>Clothsy try-on</h4><p>Generated from your two source photographs</p></div>
                <strong>PREVIEW</strong>
              </div>
              <ActualRenderFrame src={resultUrl} zoom={zoom} pan={pan} onPanStart={startPan} onPanMove={movePan} onPanEnd={endPan} />
              <p className="ci-helper-copy">AI-generated virtual try-on preview made with Clothsy AI. Fit, colour and drape may differ from the real garment.</p>
            </article>
          </div>
        ) : (
          <div className="ci-side-grid">
            <article className="ci-render-card" style={{ gridColumn: "1 / -1", width: "100%" }}>
              <div className="ci-render-head">
                <span className="ci-render-letter">AI</span>
                <div><h4>Your try-on result</h4><p>One genuine provider-generated image</p></div>
                <strong>WAITING</strong>
              </div>
              <div className="ci-render-empty">
                <div className="ci-empty-crosshair" aria-hidden="true"><i /><i /></div>
                <span className="ci-empty-orbit" aria-hidden="true"><i /></span>
                <strong>No AI result yet</strong>
                <p>Add a person photo and a garment photo, confirm consent, then start a try-on. The real Clothsy result will appear here.</p>
                <small>NO PLACEHOLDER IMAGE · NO SIMULATED FIT</small>
              </div>
            </article>
          </div>
        )}
      </div>
    );
  }

  const inspectSource = resultUrl ?? sourceGarmentPreview;
  const inspectLabel = resultUrl ? "Clothsy AI try-on result" : "Seller garment · Source image";

  return (
    <div className="ci-change-workspace">
      <div className="ci-change-intro">
        <div>
          <span className="ci-eyebrow">GARMENT DETAIL INSPECTION</span>
          <h4>Inspect the garment image.</h4>
          <p>{resultUrl ? "Select and zoom into a region of the generated try-on image. This is a manual visual inspection, not automated fit or garment-accuracy analysis." : "Inspect the seller’s garment photo while the try-on is being prepared. The generated result will replace this source image when it is ready."}</p>
        </div>
        <span className={`ci-analysis-state${resultUrl ? " is-ready" : ""}`}><i />{resultUrl ? "AI result available" : "Source image"}</span>
      </div>

      {inspectSource ? (
        <ImageRegionInspector src={inspectSource} label={inspectLabel} onRegionChange={setSelectedRegion} />
      ) : (
        <div className="ci-inspector-empty"><strong>Garment image not selected</strong><p>Add the seller’s garment photo in Source images. You’ll be able to zoom in and select a detail region here.</p></div>
      )}

      <div className="ci-analysis-rail">
        <div className="ci-analysis-copy">
          <span className="ci-eyebrow">MANUAL INSPECTION</span>
          <strong>{selectedRegion ? "Region selected" : "No region selected"}</strong>
          <p>{selectedRegion ? `${Math.round(selectedRegion.width * 100)}% × ${Math.round(selectedRegion.height * 100)}% of the image is selected for closer viewing.` : "Select a region to inspect a garment detail. DRAPE does not calculate fit, size or garment accuracy from this selection."}</p>
        </div>
      </div>
      <p className="ci-analysis-disclaimer">Region selection and zoom are visual inspection tools only. No automated garment segmentation, size inference or fit assessment is performed.</p>
    </div>
  );
}
