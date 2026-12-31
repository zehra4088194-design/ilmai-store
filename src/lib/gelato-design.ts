import { z } from "zod";

export const maxDesignBytes = 16 * 1024 * 1024;
export const maxPrintPixels = 24_000_000;
const side = z.number().int().min(300).max(6500);
export const printSpec = z.object({
  version: z.string().uuid(),
  feeCents: z.number().int().min(0).max(1_000_000),
  width: side,
  height: side,
}).refine(s => s.width * s.height <= maxPrintPixels);
export type PrintSpec = z.infer<typeof printSpec>;
export const printSetting = z.object({
  spec: printSpec,
  mockup: z.object({
    image: z.string().min(1),
    size: z.number().int().min(5).max(100),
    x: z.number().int().min(0).max(100),
    y: z.number().int().min(0).max(100),
  }).optional(),
});
export type PrintSetting = z.infer<typeof printSetting>;
export type Placement = Omit<NonNullable<PrintSetting["mockup"]>, "image">;

// Relative to a square product photograph. Use the same placement for admin
// calibration and the live preview. Never include the product photo in the PNG.
export function printPosition(width: number, height: number, placement: Placement) {
  const scale = placement.size / Math.max(width, height);
  const w = width * scale, h = height * scale;
  return {
    width: w + "%", height: h + "%",
    left: (100 - w) * placement.x / 100 + "%",
    top: (100 - h) * placement.y / 100 + "%",
  };
}
export function dollarsToCents(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,5}(\.\d{1,2})?$/.test(value)) return NaN;
  return Math.round(Number(value) * 100);
}
