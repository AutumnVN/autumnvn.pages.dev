import type { APIRoute } from 'astro';

const usernameRules = /clyde|discord|everyone|here/gi;

interface Sponsor {
    login: string;
    html_url: string;
    avatar_url: string | null;
}

interface Tier {
    monthly_price_in_dollars: number;
    is_one_time: boolean;
}

interface Sponsorship {
    sponsor: Sponsor;
    tier: Tier;
}

type SponsorshipEvent =
    | { action?: undefined }
    | {
          action: 'created' | 'cancelled' | 'pending_cancellation';
          sponsorship: Sponsorship;
          effective_date: string;
      }
    | {
          action: 'tier_changed' | 'pending_tier_change';
          sponsorship: Sponsorship;
          effective_date: string;
          changes: { tier: { from: Tier } };
      };

interface WebhookMessage {
    username: string;
    content?: string;
    avatar_url?: string;
    allowed_mentions?: { parse: string[] };
}

export const ALL: APIRoute = async ({ request, locals }) => {
    if (request.method !== 'POST') {
        return textResponse('only POST is supported', 405);
    }

    const signature = request.headers.get('x-hub-signature-256');
    if (!signature) {
        return textResponse('Missing X-Hub-Signature-256', 403);
    }

    const body = await request.arrayBuffer();
    const env = locals.runtime.env;

    if (!(await verifySignature(body, signature, env.SPONSORS_SECRET))) {
        return textResponse('Wrong signature', 403);
    }

    let event: SponsorshipEvent;
    try {
        event = JSON.parse(new TextDecoder().decode(body)) as SponsorshipEvent;
    } catch (error) {
        console.error('Failed to parse request body', error);
        return textResponse('Failed to parse request body', 400);
    }

    if (!event.action) {
        return textResponse('Ok', 200);
    }

    const { sponsor, tier } = event.sponsorship;
    const price = tier.monthly_price_in_dollars;
    const type = tier.is_one_time ? 'one time' : 'per month';
    const user = `[${sponsor.login}](<${sponsor.html_url}>)`;

    const message: WebhookMessage = {
        username: sponsor.login,
        ...(sponsor.avatar_url ? { avatar_url: sponsor.avatar_url } : {}),
    };

    switch (event.action) {
        case 'created':
            message.content = `New ${price}$ ${type} sponsor: ${user}`;
            break;
        case 'cancelled':
            message.content = `${user} cancelled their ${price}$ ${type} sponsorship`;
            break;
        case 'pending_cancellation': {
            const timestamp = Math.floor(new Date(event.effective_date).getTime() / 1000);
            message.content = `${user} scheduled a cancellation for their ${price}$ ${type} sponsorship. Will take effect <t:${timestamp}> (<t:${timestamp}:R>)`;
            break;
        }
        case 'tier_changed': {
            const previous = event.changes.tier.from;
            message.content = `${user} changed their tier from ${previous.monthly_price_in_dollars}$ ${previous.is_one_time ? 'one time' : 'per month'} to ${price}$ ${type}`;
            break;
        }
        case 'pending_tier_change': {
            const previous = event.changes.tier.from;
            const timestamp = Math.floor(new Date(event.effective_date).getTime() / 1000);
            message.content = `${user} scheduled a change of their tier from ${previous.monthly_price_in_dollars}$ ${previous.is_one_time ? 'one time' : 'per month'} to ${price}$ ${type}. Will take effect at <t:${timestamp}> (<t:${timestamp}:R>)`;
            break;
        }
        default:
            return textResponse('Ok', 200);
    }

    if (!(await sendWebhook(message, env.SPONSORS_WEBHOOK_URL))) {
        return textResponse('Failed to execute webhook', 502);
    }

    return textResponse('Ok', 200);
};

async function sendWebhook(message: WebhookMessage, url: string) {
    message.allowed_mentions = { parse: [] };
    message.username = message.username.replace(usernameRules, '[banned]').slice(0, 80);

    try {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(message),
        });

        return res.ok;
    } catch (error) {
        console.error('Failed to post to webhook', error);
        return false;
    }
}

async function verifySignature(body: ArrayBuffer, signature: string, secret: string) {
    const prefix = 'sha256=';
    if (!signature.startsWith(prefix)) {
        return false;
    }

    const mac = signature.slice(prefix.length);
    if (!/^[0-9a-f]{64}$/i.test(mac)) {
        return false;
    }

    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const bytes = Uint8Array.from({ length: 32 }, (_, index) => parseInt(mac.slice(index * 2, index * 2 + 2), 16));

    return crypto.subtle.verify('HMAC', key, bytes, body);
}

function textResponse(body: string, status: number) {
    return new Response(`${body}\n`, { status });
}
