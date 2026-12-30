import test from "node:test";
import assert from "node:assert/strict";
import { productGallery } from "./product-gallery";
const upload = {
  id: "mine",
  url: "https://store.test/a",
  mediaType: "image" as const,
  isPrimary: true,
  sortOrder: 0,
};
const photos = ["https://supplier.test/one", "https://supplier.test/two"];
for (const source of ["hhc", "markaz", "apna"]) {
  test(
    source + " custom cover preserves gallery and permits switching back",
    () => {
      const custom = productGallery([upload], source, photos, "mine", "test");
      assert.deepEqual(
        custom.map((m) => m.id),
        ["mine", source + "-0", source + "-1"],
      );
      const reset = productGallery(
        [upload],
        source,
        photos,
        source + "-1",
        "test",
      );
      assert.equal(reset[0]?.url, photos[1]);
      assert.equal(reset.filter((m) => m.isPrimary).length, 1);
      assert.equal(upload.isPrimary, true);
      assert.equal(
        productGallery([], source, photos, "deleted", "test")[0]?.url,
        photos[0],
      );
    },
  );
}
test("invalid IDs and supplier media cannot replace unrelated products", () => {
  assert.deepEqual(productGallery([upload], "local", photos, "hhc-0", "test"), [
    upload,
  ]);
  assert.deepEqual(
    productGallery([], "hhc", ["javascript:void(0)"], "hhc-0", "test"),
    [],
  );
});
