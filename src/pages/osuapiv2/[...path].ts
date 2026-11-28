import type { APIRoute } from 'astro';

const TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const API_URL = 'https://osu.ppy.sh/api/v2';

interface Token {
    access_token: string;
}

export const GET: APIRoute = async ({ request, locals }) => {
    const { access_token } = (await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded',
        },
        body: `client_id=23616&client_secret=${locals.runtime.env.OSU_CLIENT_SECRET}&grant_type=client_credentials&scope=public`,
    }).then((res) => res.json())) as Token;

    const url = new URL(request.url);
    const response = await fetch(`${API_URL}/${url.pathname.replace(/^\/osuapiv2\/?/, '')}${url.search}`, {
        headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            authorization: `Bearer ${access_token}`,
        },
    });

    const headers = new Headers(response.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    headers.delete('transfer-encoding');

    return new Response(await response.text(), {
        status: response.status,
        headers,
    });
};
