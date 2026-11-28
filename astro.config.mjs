import cloudflare from '@astrojs/cloudflare';
import { defineConfig } from 'astro/config';
import path from 'path';

// https://astro.build/config
export default defineConfig({
    site: 'https://autumnvn.pages.dev',
    output: 'server',
    adapter: cloudflare({
        imageService: 'compile',
    }),
    prefetch: true,
    vite: {
        resolve: {
            alias: {
                '@': path.resolve('./src'),
            },
        },
    },
});
