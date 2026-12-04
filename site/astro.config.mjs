// @ts-check
import { defineConfig } from 'astro/config';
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
  // The real address, e.g. https://neboolyte.com. Set SITE_URL in the deploy settings.
  site: process.env.SITE_URL || undefined,
  devToolbar: { enabled: false },
  integrations: [dropLab],
});
