/// <reference types="astro/client" />

type CloudflareRuntime = import('@astrojs/cloudflare').Runtime<Env>;

interface Env {
    GITHUB_TOKEN?: string;
    OSU_CLIENT_SECRET: string;
    SPONSORS_SECRET: string;
    SPONSORS_WEBHOOK_URL: string;
    COUNT: {
        get(key: string): Promise<string | null>;
        put(key: string, value: string): Promise<void>;
    };
}

declare namespace App {
    interface Locals extends CloudflareRuntime { }
}
