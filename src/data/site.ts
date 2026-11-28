export interface Link {
    label: string;
    href: string;
    icon: 'github' | 'discord' | 'steam' | 'osu' | 'youtube' | 'facebook' | 'twitter' | 'mail';
}

export interface Friend {
    title: string;
    image: string;
    url: string;
}

export const site = {
    name: 'AutumnVN',
    url: 'https://autumnvn.pages.dev',
    title: 'AutumnVN',
    description: "Hi! I'm AutumnVN, a dude from Vietnam :3",
    bio: "Hi! I'm AutumnVN, a dude from Vietnam. Nice to meet you :3",
    themeColor: '#66ff99',

    github: 'AutumnVN',
    discord: {
        id: '393694671383166998',
        handle: 'autumnvn',
    },
    anilist: {
        id: '6851565',
        handle: 'AutumnVN',
    },

    timezone: 'Asia/Ho_Chi_Minh',
    timezoneLabel: 'ICT',

    projects: {
        count: 6,
        exclude: ['usrbg', 'debloat-premid'],
    },

    links: [
        {
            label: 'GitHub',
            href: 'https://github.com/AutumnVN',
            icon: 'github',
        },
        {
            label: 'Discord',
            href: 'https://discord.com/users/393694671383166998',
            icon: 'discord',
        },
        {
            label: 'Steam',
            href: 'https://steamcommunity.com/id/AutumnVN',
            icon: 'steam',
        },
        {
            label: 'osu!',
            href: 'https://osu.ppy.sh/users/26086345',
            icon: 'osu',
        },
        {
            label: 'YouTube',
            href: 'https://www.youtube.com/@AutumnVN',
            icon: 'youtube',
        },
        {
            label: 'Facebook',
            href: 'https://www.facebook.com/autumnvnchino',
            icon: 'facebook',
        },
        {
            label: 'Twitter',
            href: 'https://twitter.com/autumnvnchino',
            icon: 'twitter',
        },
        {
            label: 'Email',
            href: 'mailto:autumnvnchino@gmail.com',
            icon: 'mail',
        },
    ] satisfies Link[],

    friends: [
        {
            title: 'stelladb',
            image: '/stelladb.avif',
            url: 'https://stelladb.pages.dev',
        },
    ] satisfies Friend[],
};
