import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ilmAI Store",
    short_name: "ilmAI Store",
    description: "Browse books, study notes and tech. Track your IlmAI orders.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#ffffff",
    icons: [192, 512].map((size) => ({
      src: "/app-" + size + ".png?v=violet-1",
      sizes: size + "x" + size,
      type: "image/png",
    })),
    shortcuts: [
      { name: "Shop", url: "/store" },
      { name: "Study notes", url: "/store/ilm-ai-notes" },
      { name: "My orders", url: "/orders" },
    ],
  };
}
