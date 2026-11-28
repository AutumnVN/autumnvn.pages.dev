const SOCKET_URL = 'wss://api.lanyard.rest/socket';
const DISCORD_CDN = 'https://cdn.discordapp.com';
const DISCORD_API = 'https://discord.com/api/v10';

const ACTIVITY_TYPE = ['Playing', 'Streaming to', 'Listening to', 'Watching', 'Custom status', 'Competing in'];
const STATUS_COLOR = { online: '#4b8', idle: '#fa1', dnd: '#f44', offline: '#778' };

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

    const padZero = (n) => `${n}`.padStart(2, '0');

    let timestamp = 'undefined undefined';
    let timer;

    const setRpcTimestamp = (value = 'undefined undefined') => {
        timestamp = value;
        clearInterval(timer);

        if (value === 'undefined undefined') {
            update('timestamp', 'textContent', '');
            update('timebar', 'style', 'display: none');
            return;
        }

        const render = () => {
            const now = Date.now();
            const [start, end] = timestamp.split(' ').map((part) => (part === 'undefined' ? undefined : +part));

            if (start === undefined || end === undefined) {
                const point = start ?? end;
                const diff = Math.abs(point - now);
                const hour = Math.floor(diff / 1000 / 60 / 60);
                const minute = Math.floor(diff / 1000 / 60) % 60;
                const second = Math.floor(diff / 1000) % 60;

                update('timestamp', 'textContent', `${hour ? `${padZero(hour)}:` : ''}${padZero(minute)}:${padZero(second)} ${point > now ? 'left' : 'elapsed'}`);
                update('timebar', 'style', 'display: none');
                return;
            }

            const total = end - start;
            const current = now < end ? now - start : total;
            const progress = (current / total) * 100;
            const currentHour = Math.floor(current / 1000 / 60 / 60);
            const currentMinute = Math.floor(current / 1000 / 60) % 60;
            const currentSecond = Math.floor(current / 1000) % 60;
            const totalHour = Math.floor(total / 1000 / 60 / 60);
            const totalMinute = Math.floor(total / 1000 / 60) % 60;
            const totalSecond = Math.floor(total / 1000) % 60;

            update('timestamp', 'textContent', '');
            update('current', 'textContent', `${currentHour ? `${padZero(currentHour)}:` : ''}${padZero(currentMinute)}:${padZero(currentSecond)}`);
            update('total', 'textContent', `${totalHour ? `${padZero(totalHour)}:` : ''}${padZero(totalMinute)}:${padZero(totalSecond)}`);
            update('fill', 'style', `width: ${Math.max(0, Math.min(100, progress))}%`);
            update('timebar', 'style', 'display: flex');
        };

        render();
        timer = setInterval(render, 1000);
    };

    const render = ({ discord_user, discord_status, activities }) => {
        const avatar = discord_user.avatar
            ? `${DISCORD_CDN}/avatars/${discord_user.id}/${discord_user.avatar}.webp?size=80`
            : `${DISCORD_CDN}/embed/avatars/${(BigInt(discord_user.id) >> 22n) % 6n}.png`;

        update('avatar', 'style', `background-image: url(${avatar})`);
        update('name', 'textContent', discord_user.global_name ?? discord_user.username);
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
            const px = size === 'large' ? 160 : 60;
            const asset = activity.assets?.[`${size}_image`];
            const target = size === 'large' ? 'art' : 'small';

            if (!asset) {
                update(target, 'style', '');

                if (size === 'large' && activity.application_id) {
                    const applicationId = activity.application_id;
                    const icon = appIcons.get(applicationId);

                    if (icon) {
                        update(target, 'style', `background-image: url(${DISCORD_CDN}/app-icons/${applicationId}/${icon}.png?size=${px})`);
                    } else if (icon === undefined) {
                        loadAppIcon(applicationId)
                            .then((hash) => {
                                if (hash && activeApplication === applicationId) {
                                    update(target, 'style', `background-image: url(${DISCORD_CDN}/app-icons/${applicationId}/${hash}.png?size=${px})`);
                                }
                            })
                            .catch((error) => console.error(`Discord app icon unavailable: ${error instanceof Error ? error.message : error}`));
                    }
                }

                if (size === 'small') update('large-object', 'mask', '');
                continue;
            }

            let url;
            if (asset.startsWith('mp:')) url = `https://media.discordapp.net/${asset.slice(3)}?width=${px}&height=${px}`;
            else if (asset.startsWith('spotify:')) url = `https://i.scdn.co/image/${asset.slice(8)}`;
            else url = `${DISCORD_CDN}/app-assets/${activity.application_id}/${asset}.png?size=${px}`;

            update(target, 'style', `background-image: url(${url})`);
            if (size === 'small') update('large-object', 'mask', 'url(#mask-large-image)');
        }

        update('status', 'textContent', ACTIVITY_TYPE[activity.type]);
        update('activity', 'textContent', activity.name);
        update('details', 'textContent', activity.details ?? '');
        update('state', 'textContent', activity.state ?? '');

        setRpcTimestamp(`${activity.timestamps?.start} ${activity.timestamps?.end}`);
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
