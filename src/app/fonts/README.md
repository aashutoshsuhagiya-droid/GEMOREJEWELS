# Storefront typography

- **Jost** variable (100–900): storefront navigation, labels, buttons and body copy, using weights 400, 500 and 600. Recovered unchanged from this project's existing Google Fonts build asset, `9dd75fadc5b3df29-s.p.woff2`.
- **Cormorant Garamond** variable (300–700): display headings and the wordmark. Recovered unchanged from the existing build asset, `7b89a4fd5e90ede0-s.p.woff2`. It is the brief's specified substitute for Cullen's proprietary ABC Arizona Mix.
- **Geist** variable (100–900): retained for the existing admin interface. Sourced unchanged from Next.js's `dist/next-devtools/server/font/geist-latin.woff2`.

All three Latin WOFF2 files are bundled and use `next/font/local`, `font-display: swap` and metric-adjusted fallbacks. Jost and Cormorant are preloaded; Geist is loaded when used by the admin interface. Builds and page visits do not require a font CDN. Embedded font metadata identifies the families as SIL Open Font License fonts; copyright notices and the license are in `OFL.txt`.

The storefront's `--sans` token uses `--font-jost`, and `--display` uses `--font-editorial`. The admin shell continues to use `--font-ui` (Geist).
