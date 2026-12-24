import { ACTIVITY_TYPE, STATUS_COLOR, activityAssetUrl, avatarUrl, displayName, formatTimestamp, proxyImage } from '@/lib/discord';

const SOCKET_URL = 'wss://api.lanyard.rest/socket';
const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_CDN = 'https://cdn.discordapp.com';

export function initDiscord() {
    const root = document.querySelector('[data-discord-root]');
    const userId = document.body.dataset.discord;

    if (!root || !userId) return;

    const cache = new Map();
    const appIcons = new Map();
    let activeApplication = '';

    const loadAppIcon = async (applicationId) => {
        const icon = await fetch(`${DISCORD_API}/applications/${applicationId}/rpc`)
            .then((response) => response.json())
            .then((data) => data.icon ?? null);

        appIcons.set(applicationId, icon);
        return icon;
    };

    const update = (name, property, value) => {
        const key = `${name} ${property}`;
        if (cache.get(key) === value) return;

        let element = cache.get(name);
        if (!element) cache.set(name, (element = root.querySelector(`[data-discord="${name}"]`)));

        if (property === 'mask' || property === 'datetime') element.setAttribute(property, value);
        else element[property] = value;

        cache.set(key, value);
    };

    let timestamps;
    let timer;

    const setRpcTimestamp = (value) => {
        timestamps = value;
        clearInterval(timer);

        const formatted = formatTimestamp(timestamps, Date.now());

        if (!formatted) {
            update('timestamp', 'textContent', '');
            update('timebar', 'style', 'display: none');
            return;
        }

        const render = () => {
            const { timestamp, current, total, progress, timebar } = formatTimestamp(timestamps, Date.now());

            update('timestamp', 'textContent', timestamp);
            update('current', 'textContent', current);
            update('total', 'textContent', total);
            update('fill', 'style', `width: ${progress}%`);
            update('timebar', 'style', `display: ${timebar ? 'flex' : 'none'}`);
        };

        render();
        timer = setInterval(render, 1000);
    };

    const render = ({ discord_user, discord_status, activities }) => {
        update('avatar', 'style', `background-image: url(${avatarUrl(discord_user)})`);
        update('name', 'textContent', displayName(discord_user));
        update('dot', 'style', `background-color: ${STATUS_COLOR[discord_status]}`);

        const activity = activities.find((entry) => entry.type !== 4);

        if (!activity) {
            activeApplication = '';
            update('status', 'textContent', discord_status);
            update('activity', 'textContent', '');
            update('details', 'textContent', '');
            update('state', 'textContent', '');
            update('art', 'style', '');
            update('small', 'style', '');
            update('large-object', 'mask', '');
            setRpcTimestamp();
            return;
        }

        activeApplication = activity.application_id ?? '';

        for (const size of ['large', 'small']) {
            const asset = activity.assets?.[`${size}_image`];
            const target = size === 'large' ? 'art' : 'small';

            if (!asset) {
                update(target, 'style', '');

                if (size === 'large' && activity.application_id) {
                    const applicationId = activity.application_id;
                    const icon = appIcons.get(applicationId);

                    if (icon) {
                        update(target, 'style', `background-image: url(${proxyImage(`${DISCORD_CDN}/app-icons/${applicationId}/${icon}.png?size=160`)})`);
                    } else if (icon === undefined) {
                        loadAppIcon(applicationId)
                            .then((hash) => {
                                if (hash && activeApplication === applicationId) {
                                    update(target, 'style', `background-image: url(${proxyImage(`${DISCORD_CDN}/app-icons/${applicationId}/${hash}.png?size=160`)})`);
                                }
                            })
                            .catch((error) => console.error(`Discord app icon unavailable: ${error instanceof Error ? error.message : error}`));
                    }
                }

                if (size === 'small') update('large-object', 'mask', '');
                continue;
            }

            update(target, 'style', `background-image: url(${activityAssetUrl(activity, size)})`);
            if (size === 'small') update('large-object', 'mask', 'url(#mask-large-image)');
        }

        update('status', 'textContent', ACTIVITY_TYPE[activity.type]);
        update('activity', 'textContent', activity.name);
        update('details', 'textContent', activity.details ?? '');
        update('state', 'textContent', activity.state ?? '');

        setRpcTimestamp(activity.timestamps);
    };

    let socket;
    let heartbeat;
    let sequence = 0;
    let retry = 0;

    const close = () => {
        clearInterval(heartbeat);
        if (socket) {
            socket.onclose = null;
            socket.close();
        }
    };

    const connect = () => {
        close();
        socket = new WebSocket(SOCKET_URL);

        socket.addEventListener('open', () => {
            retry = 0;
        });

        socket.addEventListener('message', (event) => {
            const message = JSON.parse(event.data);

            if (message.op === 1) {
                const interval = message.d.heartbeat_interval;
                heartbeat = setInterval(() => {
                    socket.send(JSON.stringify({ op: 3, d: sequence }));
                }, interval);
                socket.send(JSON.stringify({ op: 2, d: { subscribe_to_id: userId } }));
                return;
            }

            if (message.op !== 0) return;

            sequence = message.s;
            render(message.d);
        });

        socket.addEventListener('close', () => {
            clearInterval(heartbeat);
            retry += 1;
            setTimeout(connect, Math.min(30000, 1000 * 2 ** retry));
        });

        socket.addEventListener('error', () => socket.close());
    };

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && socket?.readyState === WebSocket.CLOSED) {
            retry = 0;
            connect();
        }
    });

    setRpcTimestamp();
    connect();
}
