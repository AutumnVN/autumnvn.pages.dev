const API = 'https://api.lanyard.rest/v1';
const CDN = 'https://cdn.discordapp.com';

export const proxyImage = (url: string) => `https://wsrv.nl/?url=${encodeURIComponent(url)}&output=webp`;

export type DiscordStatus = 'online' | 'idle' | 'dnd' | 'offline';

export interface DiscordUser {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
}

export interface DiscordActivity {
    type: number;
    name: string;
    details?: string;
    state?: string;
    application_id?: string;
    assets?: {
        large_image?: string;
        large_text?: string;
        small_image?: string;
        small_text?: string;
    };
    timestamps?: {
        start?: number;
        end?: number;
    };
}

export interface Lanyard {
    discord_user: DiscordUser;
    discord_status: DiscordStatus;
    activities: DiscordActivity[];
}

export const ACTIVITY_TYPE = ['Playing', 'Streaming to', 'Listening to', 'Watching', 'Custom status', 'Competing in'];
export const STATUS_COLOR: Record<DiscordStatus, string> = { online: '#4b8', idle: '#fa1', dnd: '#f44', offline: '#778' };

export async function getLanyard(userId: string): Promise<Lanyard> {
    const response = await fetch(`${API}/users/${userId}`);
    const { success, data } = (await response.json()) as { success: boolean; data: Lanyard };

    if (!response.ok || !success) throw new Error(`Lanyard responded with ${response.status}`);

    return data;
}

export const avatarUrl = (user: DiscordUser) =>
    proxyImage(
        user.avatar
            ? `${CDN}/avatars/${user.id}/${user.avatar}.webp?size=80`
            : `${CDN}/embed/avatars/${(BigInt(user.id) >> 22n) % 6n}.png`,
    );

export const displayName = (user: DiscordUser) => user.global_name ?? user.username;

export const activityAssetUrl = (activity: DiscordActivity, size: 'large' | 'small') => {
    const px = size === 'large' ? 160 : 60;
    const asset = activity.assets?.[`${size}_image`];

    if (!asset) return '';

    if (asset.startsWith('mp:')) return proxyImage(`https://media.discordapp.net/${asset.slice(3)}?width=${px}&height=${px}`);
    if (asset.startsWith('spotify:')) return proxyImage(`https://i.scdn.co/image/${asset.slice(8)}`);

    return proxyImage(`${CDN}/app-assets/${activity.application_id}/${asset}.png?size=${px}`);
};

const padZero = (value: number) => `${value}`.padStart(2, '0');

export const formatTimestamp = (timestamps: DiscordActivity['timestamps'], now: number) => {
    const start = timestamps?.start;
    const end = timestamps?.end;

    if (start !== undefined && end !== undefined) {
        const total = end - start;
        const current = now < end ? now - start : total;
        const currentHour = Math.floor(current / 1000 / 60 / 60);
        const currentMinute = Math.floor(current / 1000 / 60) % 60;
        const currentSecond = Math.floor(current / 1000) % 60;
        const totalHour = Math.floor(total / 1000 / 60 / 60);
        const totalMinute = Math.floor(total / 1000 / 60) % 60;
        const totalSecond = Math.floor(total / 1000) % 60;

        return {
            timestamp: '',
            current: `${currentHour ? `${padZero(currentHour)}:` : ''}${padZero(currentMinute)}:${padZero(currentSecond)}`,
            total: `${totalHour ? `${padZero(totalHour)}:` : ''}${padZero(totalMinute)}:${padZero(totalSecond)}`,
            progress: Math.max(0, Math.min(100, (current / total) * 100)),
            timebar: true,
        };
    }

    const point = start ?? end;

    if (point === undefined) return null;

    const diff = Math.abs(point - now);
    const hour = Math.floor(diff / 1000 / 60 / 60);
    const minute = Math.floor(diff / 1000 / 60) % 60;
    const second = Math.floor(diff / 1000) % 60;

    return {
        timestamp: `${hour ? `${padZero(hour)}:` : ''}${padZero(minute)}:${padZero(second)} ${point > now ? 'left' : 'elapsed'}`,
        current: '',
        total: '',
        progress: 0,
        timebar: false,
    };
};
