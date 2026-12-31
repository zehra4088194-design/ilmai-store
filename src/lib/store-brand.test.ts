import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import manifest from "../app/manifest";

function dimensions(path: string) {
  const png = readFileSync(path);
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)].join("x");
}

test("Store manifest and Next metadata icons are packaged at their advertised sizes", () => {
  const icons = manifest().icons ?? [];
  assert.deepEqual(icons.map((icon) => icon.sizes), ["192x192", "512x512"]);
  for (const icon of icons) {
    const url = new URL(icon.src, "https://ilmai.store");
    assert.equal(url.origin, "https://ilmai.store");
    assert.equal(dimensions("public" + url.pathname), icon.sizes);
  }
  assert.equal(dimensions("src/app/icon.png"), "512x512");
  assert.equal(dimensions("src/app/apple-icon.png"), "180x180");
});

test("Store logo and browser icon use the approved Google Play PNG", () => {
  const playIcon = readFileSync("public/app-512.png");
  const hash = createHash("sha256").update(playIcon).digest("hex");
  assert.equal(hash, "1d914db76fc073fd5546d57f4f18a84cfe6198d2528b1613b3ea711cf7e0534e");
  assert.deepEqual(readFileSync("src/app/icon.png"), playIcon);
  assert.equal(manifest().icons?.find((icon) => icon.sizes === "512x512")?.src, "/app-512.png?v=" + hash.slice(0, 8));
});

test("The Store favicon includes complete square images for small and large tabs", () => {
  const ico = readFileSync("src/app/favicon.ico");
  assert.equal(ico.readUInt32LE(0), 65536);
  const count = ico.readUInt16LE(4);
  const sizes = new Set<number>();
  for (let index = 0; index < count; index++) {
    const pos = 6 + 16 * index;
    const size = ico.readUInt8(pos) || 256;
    assert.equal(size, ico.readUInt8(pos + 1) || 256);
    const length = ico.readUInt32LE(pos + 8);
    const offset = ico.readUInt32LE(pos + 12);
    assert.ok(length > 0 && offset >= 6 + 16 * count && offset + length <= ico.length);
    sizes.add(size);
  }
  for (const size of [16, 32, 48, 64]) assert.ok(sizes.has(size));
});
