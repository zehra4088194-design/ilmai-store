"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { ImagePlus, Minus, Plus, X } from "lucide-react";
import { maxDesignBytes, printPosition, type PrintSetting } from "@/lib/gelato-design";

export type EditorHandle = { exportPrint: () => Promise<Blob> };
const colors = [
  ["Ink", "#14233c"], ["White", "#ffffff"], ["Ocean", "#0c766e"],
  ["Berry", "#b52257"], ["Gold", "#d19b32"],
] as const;

export default function PrintEditor({ setting, editor, changed, disabled }: {
  setting: PrintSetting; editor: Ref<EditorHandle>; changed: () => void; disabled: boolean;
}) {
  const { spec: { width, height }, mockup } = setting;
  const canvas = useRef<HTMLCanvasElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement>();
  const [name, setName] = useState("");
  const [ink, setInk] = useState<string>(colors[0][1]);
  const [paper, setPaper] = useState("");
  const [zoom, setZoom] = useState(100);
  const [x, setX] = useState(50), [y, setY] = useState(50);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [flat, setFlat] = useState(!mockup);
  const [broken, setBroken] = useState(false);
  const sequence = useRef(0);
  const text = name.trim();
  const hasArt = !!(photo || text);
  const imageHeight = text && photo ? height * 0.78 : height;
  const scale = photo ? Math.min(width / photo.naturalWidth, imageHeight / photo.naturalHeight) * zoom / 100 : 1;
  const onProduct = mockup && !flat && !broken;
  useEffect(() => () => { sequence.current++; }, []);
  async function pick(file?: File) {
    const index = ++sequence.current;
    changed();
    setPhoto(undefined);
    setError("");
    setZoom(100); setX(50); setY(50);
    setLoading(!!file);
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      if (file.size > 12 * 1024 * 1024) throw Error();
      const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      if (!(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) &&
          !(bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71)) throw Error();
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 48_000_000) throw Error();
      if (index === sequence.current) setPhoto(image);
    } catch {
      if (index === sequence.current) setError("Choose a valid JPG or PNG up to 12 MB and 48 megapixels.");
    } finally {
      URL.revokeObjectURL(url);
      if (index === sequence.current) setLoading(false);
    }
  }

  // Preview and export share the very same full-resolution pixels. The mockup,
  // shadows, captions and controls live outside this canvas.
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (paper) {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
    }
    if (photo) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, imageHeight);
      ctx.clip();
      const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, (width - w) * x / 100, (imageHeight - h) * y / 100, w, h);
      ctx.restore();
    }
    if (text) {
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "inherit";
      const size = Math.min(width * .2, height * (photo ? .105 : .24));
      ctx.font = "bold " + size + "px Arial, sans-serif";
      const fit = Math.min(1, width * .88 / Math.max(ctx.measureText(text).width, 1));
      ctx.font = "bold " + (size * fit) + "px Arial, sans-serif";
      ctx.fillText(text, width / 2, height * (photo ? .89 : .5), width * .9);
    }
  }, [width, height, photo, text, ink, paper, x, y, scale, imageHeight]);

  useImperativeHandle(editor, () => ({
    async exportPrint() {
      const layer = canvas.current;
      if (loading || error || !hasArt) throw Error("Add a name or a photo and check your preview first.");
      if (text && ink === paper) throw Error("Choose a name color that contrasts with the background.");
      if (!layer?.getContext("2d")) throw Error("Your device could not draw this size. Try a different device.");
      return new Promise<Blob>((resolve, reject) => layer.toBlob(blob => {
        if (blob && blob.size <= maxDesignBytes) resolve(blob);
        else reject(Error("Print file exceeds 16 MB or could not be exported. Try a simpler image."));
      }, "image/png"));
    },
  }));
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-5 md:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <div className="relative mx-auto flex aspect-square w-full max-w-md items-center justify-center overflow-hidden rounded-2xl bg-[#e9eef3]">
          {onProduct && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="absolute inset-0 h-full w-full object-contain" src={mockup.image}
              alt="Blank product" onError={() => setBroken(true)} />
          )}
          <canvas ref={canvas} width={width} height={height} aria-label="Live print preview"
            style={printPosition(width,height,onProduct ? mockup : {size:86,x:50,y:50})}
            className={"absolute " + (onProduct ? "" : "rounded-sm bg-transparent ring-1 ring-slate-400/50")} />
          {!hasArt && <span className="relative rounded-full bg-white/95 px-4 py-2 text-center text-sm text-slate-600">
            {loading ? "Reading photo…" : "Your photo or name will appear here"}
          </span>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <strong>{onProduct ? "Product preview" : "Print preview"} · {width} × {height} px</strong>
          {mockup && !broken && <button type="button" className="font-semibold text-teal-800 underline"
            onClick={() => setFlat(!flat)}>{flat ? "Show on product" : "View print file"}</button>}
        </div>
        <p className="text-xs leading-5 text-slate-600">
          {onProduct ? "Placement is approximate. " : "The grey preview area will not print. "}
          Only your custom artwork replaces the original design. Check edges and spelling.
        </p>
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex gap-2">
          <button type="button" onClick={() => upload.current?.click()}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-teal-600 bg-teal-50 p-4 font-semibold text-teal-900">
            <ImagePlus size={20}/>{photo ? "Replace photo" : "Add your photo"}
          </button>
          <input type="file" ref={upload} className="hidden" accept="image/png,image/jpeg"
            aria-label="Choose photo" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void pick(file); }} />
          {(photo || error) && <button type="button" aria-label="Remove photo" onClick={() => void pick()} className="rounded-xl border px-3"><X size={18}/></button>}
        </div>
        <p className="text-xs text-slate-500">JPG or PNG · up to 12 MB</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {photo && <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2">Zoom
            <Minus size={15}/><input type="range" min="50" max="300" step="5" value={zoom}
              onChange={e => { changed(); setZoom(+e.target.value); }} className="min-w-0 flex-1 accent-teal-700"/><Plus size={15}/>{zoom}%
          </label>
          {(["Horizontal","Vertical"] as const).map((label,i) => <label key={label} className="flex items-center gap-2">
            {label}<input type="range" value={i ? y : x}
              onChange={e => { changed(); (i ? setY : setX)(+e.target.value); }} className="min-w-0 flex-1 accent-teal-700"/>
          </label>)}
          {scale > 1.25 && <p className="text-xs text-amber-800">This photo may look soft in print. Try a larger photo or zoom out.</p>}
        </div>}
        <label className="block text-sm font-semibold">Name or message
          <input type="text" maxLength={40} dir="auto" placeholder="Type a name" value={name}
            onChange={e => { changed(); setName(e.target.value); }}
            className="mt-2 block w-full rounded-xl border bg-white px-3 py-3 text-base font-normal" />
        </label>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          Name color
          {colors.map(([label, value]) => <button key={label} type="button" aria-label={label}
            aria-pressed={ink === value} onClick={() => { changed(); setInk(value); }}
            className="h-7 w-7 rounded-full border border-slate-300 aria-pressed:ring-2 aria-pressed:ring-teal-700 aria-pressed:ring-offset-2"
            style={{backgroundColor:value}} />)}
        </div>
        <label className="block text-sm font-semibold">Print background
          <select className="mt-2 w-full rounded-xl border bg-white p-3 font-normal" value={paper}
            onChange={e => { changed(); setPaper(e.target.value); }}>
            <option value="">Transparent</option><option value="#ffffff">White</option>
            <option value="#14233c">Ink</option><option value="#f4e7ce">Sand</option>
          </select>
        </label>
        <p className="text-xs leading-5 text-slate-600">Use a photo you have permission to print. Your design stays on this device until you start card checkout.</p>
      </div>
    </fieldset>
  );
}
