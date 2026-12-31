import customerAssets from "./shared/runi-customer-assets.mjs";
// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://runidesigns.com",
  integrations: [customerAssets(), sitemap({filter: page=>new URL(page).pathname!=="/runi-tap/showcase/runi-designs/"&&!/(\/my-runi\/?|\/runi-admin\/?|\/tap(?:\/|$))/.test(new URL(page).pathname)})],
});