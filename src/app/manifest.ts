import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Global Guidance",
    short_name: "Global Guidance",
    description: "Global Guidance staff and student portal.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#07101f",
    theme_color: "#07101f",
    icons: [
      { src: "/brand/gg-app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/gg-app-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
