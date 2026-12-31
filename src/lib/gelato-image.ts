import sharp from "sharp";
import { PrintError } from "./gelato";
import { maxDesignBytes, maxPrintPixels, type PrintSpec } from "./gelato-design";

// Accept only the flattened print layer from the editor. Never store source
// photos, EXIF, embedded documents or buyer-provided URLs/filenames.
export async function normalizeArtwork(file: File | undefined, spec?: PrintSpec) {
  if (!spec && !file) return;
  if (!spec || !file || file.type !== "image/png" || !file.size || file.size > maxDesignBytes)
    throw new PrintError("Use the design editor and request a new quote. Maximum print file is 16 MB.");
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw Error();
    const image = sharp(bytes, { limitInputPixels: maxPrintPixels, failOn: "warning" });
    const info = await image.metadata();
    if (info.format !== "png" || (info.pages ?? 1) !== 1 ||
        info.width !== spec.width || info.height !== spec.height) throw Error();
    const output = await image.toColourspace("srgb").png().toBuffer();
    if (output.length > maxDesignBytes) throw Error();
    return output;
  } catch {
    throw new PrintError("The design could not be printed at this size. Check your picture and try again.");
  }
}

export async function normalizeBlank(file: File) {
  if (file.size > 4 * 1024 * 1024) throw new PrintError("Use a blank photo under 4 MB.");
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const signature = bytes.subarray(0, 8).toString("hex");
    if (!signature.startsWith("ffd8ff") && signature !== "89504e470d0a1a0a") throw Error();
    const input = sharp(bytes, { limitInputPixels: maxPrintPixels });
    const meta = await input.metadata();
    if (meta.width !== meta.height || (meta.pages ?? 1) !== 1) throw Error();
    return await input.rotate().resize(1200,1200,{withoutEnlargement:true}).flatten({background:"#fff"}).jpeg({quality:90}).toBuffer();
  } catch {
    throw new PrintError("Use a square JPG or PNG of the blank product.");
  }
}
