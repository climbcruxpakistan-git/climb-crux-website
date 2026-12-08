import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';

export default defineConfig({
  integrations: [react()],
  adapter: vercel({
    webAnalytics: { enabled: true },
  }),
  // Most pages are statically generated (fast, SEO-friendly), but the booking
  // flow pages (marked `export const prerender = false`) render on-demand so any
  // booking number works after deploy. Astro 5 removed `output: 'hybrid'` — the
  // default `output: 'static'` now behaves identically, honouring each route's
  // own `prerender` value, so there is nothing to set here.
  // www is the canonical domain (canonical tags, sitemap and schema all use it).
  site: 'https://www.climbcruxpakistan.com',
  // Bind the dev server to every interface. By default Vite listens on
  // `localhost`, which on this machine resolves to IPv6 only ([::1]:4321), so
  // browsers/proxies that reach 127.0.0.1 get "can't connect" for a server that
  // is actually running.
  server: { host: true },
  // One canonical URL shape per page: trailing slash. Every page is built as
  // /path/index.html, so `/path` and `/path/` used to both answer 200 with
  // identical HTML — two indexable URLs per page in Search Console.
  //
  // With `always`, @astrojs/vercel writes a 308 redirect for every page route
  // (static and on-demand) from `/path` to `/path/` into the build output, so
  // the slashless variant can no longer return 200. Do NOT also set
  // `trailingSlash: true` in vercel.json: the adapter detects that combination,
  // warns about `ERR_TOO_MANY_REDIRECTS`, and silently downgrades this value to
  // `ignore` for the build — which would drop those redirects entirely.
  trailingSlash: 'always',
  // The guide page was renamed to target "islamabad"; keep the old URL working
  // with a permanent redirect so existing links and search results survive.
  // The route library now lives under the guide (/rock-climbing-guide-islamabad/
  // routes) so its URLs carry the "rock climbing guide Islamabad" keywords —
  // the old /routes hub and every /routes/<route>/ page 301 to their new homes.
  // Astro normalises these keys and matches both spellings, so `/routes` and
  // `/routes/` both land on the same rule. The `[slug]` destination is left
  // slashless on purpose: the adapter substitutes the param into the Location
  // header as `$1` only for slashless destinations, and the 308 rule from
  // `trailingSlash` above then adds the slash on the final URL.
  redirects: {
    '/rock-climbing-guide-pakistan': '/rock-climbing-guide-islamabad/',
    '/routes': '/rock-climbing-guide-islamabad/',
    '/routes/[slug]': '/rock-climbing-guide-islamabad/routes/[slug]',
    '/rock-climbing-guide-islamabad/routes': '/rock-climbing-guide-islamabad/',
  },
  vite: {
    // Astro only exposes PUBLIC_* variables to import.meta.env by default, so
    // VITE_API_URL was silently ignored (builds always used the hardcoded
    // fallback). Allow VITE_* so the documented build-time API URL works in
    // both the client bundle and the prerender/server bundle.
    envPrefix: ['VITE_', 'PUBLIC_'],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    server: {
      // Allow the dev server to serve files from this project plus the shared
      // config at ../../shared/contact.js. Providing fs.allow replaces the
      // default list, so '.' is listed explicitly to keep the project root served.
      fs: { allow: ['.', '../../shared'] },
    },
  },
});
