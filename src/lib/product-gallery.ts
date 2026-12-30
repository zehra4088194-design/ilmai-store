import type { ProductMedia } from "@/types/domain";

// Supplier images are references, not rows in product_media. Only persist
// an ID, never a short-lived signed URL or a URL supplied by the browser.
export function productGallery(
  uploads: ProductMedia[],
  supplier: unknown,
  images: unknown,
  preferred: unknown,
  title: string,
) {
  const all = uploads
    .slice()
    .sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) ||
        a.sortOrder - b.sortOrder ||
        a.id.localeCompare(b.id),
    );
  if ((supplier === "hhc" || supplier === "markaz" || supplier === "apna") && Array.isArray(images)) {
    images.forEach((url, i) => {
      if (
        typeof url === "string" &&
        /^https:\/\/[a-z0-9.-]+\//i.test(url) &&
        !url.includes("\\")
      ) {
        all.push({
          id: supplier + "-" + i,
          url,
          mediaType: "image",
          altText: title,
          isPrimary: false,
          sortOrder: i,
        });
      }
    });
  }
  const photos = all.filter((m) => m.mediaType === "image");
  const selected = photos.find((m) => m.id === preferred) ?? photos[0];
  if (!selected) return all;
  return [selected, ...all.filter((m) => m !== selected)].map((m) => ({
    ...m,
    isPrimary: m === selected,
  }));
}
