import type { MetadataRoute } from "next";

/** Token value from globals.css (DESIGN.md): canvas #ffffff — matches the white top-nav-light bar. */
const CANVAS = "#ffffff";

/** Served at /manifest.webmanifest — Add to Home screen + the "Speak a reminder" shortcut. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Ninaivu",
    short_name: "Ninaivu",
    description: "Voice-first family errand reminders. Speak an errand; whoever reaches the place hears it.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    theme_color: CANVAS,
    background_color: CANVAS,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Speak a reminder",
        short_name: "Speak",
        description: "Open Ninaivu straight into recording",
        url: "/speak?autostart=1",
        icons: [
          { src: "/icons/shortcut-speak-96.png", sizes: "96x96", type: "image/png" },
          { src: "/icons/shortcut-speak-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
    ],
  };
}
