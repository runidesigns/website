// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://runidesigns.com",
  integrations: [sitemap({filter: page=>!/(\/my-runi\/?|\/runi-admin\/?|\/tap(?:\/|$))/.test(new URL(page).pathname)})],
});