"use client";

import { useEffect, useState } from "react";
import { printPosition, type PrintSetting } from "@/lib/gelato-design";

const field = "mt-1 w-full min-w-0 rounded-xl border border-slate-300 bg-white p-2.5";
export default function DesignSettings({ current, busy, save }: {
  current?: PrintSetting;
  busy: boolean;
  save: (form: FormData) => void;
}) {
  const [enabled, setEnabled] = useState(!!current);
  const [width, setWidth] = useState(current?.spec.width.toString() ?? "");
  const [height, setHeight] = useState(current?.spec.height.toString() ?? "");
  const [photo, setPhoto] = useState("");
  const [remove, setRemove] = useState(false);
  const [placement, setPlacement] = useState({
    x: current?.mockup?.x ?? 50, y: current?.mockup?.y ?? 45, size: current?.mockup?.size ?? 42,
  });
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  const background = photo || (!remove && current?.mockup?.image);
  return (
    <details className="w-full rounded-xl bg-slate-50 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-teal-900">
        Customer customization · {current ? "On · +$" + (current.spec.feeCents / 100).toFixed(2) : "Off"}
      </summary>
      <form onSubmit={event => { event.preventDefault(); save(new FormData(event.currentTarget)); }}>
        <fieldset className="mt-4 space-y-4" disabled={busy}>
          <label className="flex items-center gap-2 font-semibold">
            <input name="enabled" type="checkbox" checked={enabled}
              onChange={event => setEnabled(event.target.checked)} />
            Offer photo and name printing alongside the ready-made design
          </label>
          {enabled && <>
            <p>Use this for single-sided PNG products only. Enter the full default print area from the Gelato template, including any bleed. The custom file replaces the ready-made artwork.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label>Customization fee (USD)
                <input name="fee" className={field} type="number" min="0" max="10000" step="0.01" required
                  defaultValue={current ? (current.spec.feeCents / 100).toFixed(2) : "0.00"} />
              </label>
              <label>Width (px)
                <input name="width" className={field} type="number" min="300" max="6500" required
                  value={width} onChange={e => setWidth(e.target.value)} />
              </label>
              <label>Height (px)
                <input name="height" className={field} type="number" min="300" max="6500" required
                  value={height} onChange={e => setHeight(e.target.value)} />
              </label>
            </div>
            <p className="text-xs text-slate-600">Up to 24 megapixels. The fee applies once per custom item, including when both a name and photo are added.</p>
            <label className="block">Blank product photo for the live preview (optional)
              <input className={field} name="blank" type="file" accept="image/png,image/jpeg"
                onChange={e => {
                  const f = e.target.files?.[0];
                  setPhoto(f ? URL.createObjectURL(f) : "");
                  setRemove(false);
                }} />
            </label>
            <p>Use a square JPG or PNG up to 4 MB. Without a blank photo, shoppers see a flat print preview.</p>
            {current?.mockup && !photo && <label className="block">
              <input type="checkbox" name="removeBlank" checked={remove} onChange={e => setRemove(e.target.checked)} /> Remove blank photo
            </label>}
            {background && <div className="grid items-center gap-4 sm:grid-cols-2">
              <div className="relative mx-auto aspect-square w-full max-w-64">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="h-full w-full rounded-xl object-contain" src={background} alt="Blank product" />
                {Number(width) > 0 && Number(height) > 0 && (
                  <div className="absolute border-2 border-dashed border-teal-700 bg-teal-500/30"
                    style={printPosition(Number(width), Number(height), placement)} />
                )}
              </div>
              <div>
                <p className="mb-3 text-xs">Align the teal print area on the photo. This only changes the mockup.</p>
                {(["size", "x", "y"] as const).map(k => <label className="mb-2 block" key={k}>
                  {{size:"Size",x:"Horizontal",y:"Vertical"}[k]} · {placement[k]}%
                  <input name={k} type="range" className="block w-full accent-teal-800" min={k === "size" ? 5 : 0}
                    max="100" value={placement[k]} onChange={e => setPlacement({...placement,[k]: Number(e.target.value)})} />
                </label>)}
              </div>
            </div>}
          </>}
          <button className="rounded-xl bg-teal-800 px-4 py-3 font-bold text-white disabled:opacity-50">Save customization</button>
        </fieldset>
      </form>
    </details>
  );
}
