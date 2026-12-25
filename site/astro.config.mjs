// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// The design lab (src/pages/lab) stays available in `npm run dev`, but is removed from every build
// so it is never published.
const dropLab = {
  name: 'drop-design-lab',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      await rm(new URL('lab/', dir), { recursive: true, force: true });
      await rm(fileURLToPath(new URL('lab', dir)) + '.html', { force: true });
    },
  },
};

// https://astro.build/config
export default defineConfig({
  // The live address. SITE_URL overrides it (for example for a staging copy).
  site: process.env.SITE_URL || 'https://neboolyte.com',
  redirects: { '/yesko': '/#products' },
  devToolbar: { enabled: false },
  integrations: [sitemap({ filter: (page) => !page.includes('/lab') && !page.includes('/admin') }), dropLab],
});
