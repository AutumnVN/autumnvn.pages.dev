const API_URL = 'https://graphql.anilist.co';

const TIME_UNIT = [
    ['year', 60 * 60 * 24 * 365],
    ['month', 60 * 60 * 24 * 30],
    ['week', 60 * 60 * 24 * 7],
    ['day', 60 * 60 * 24],
    ['hour', 60 * 60],
    ['minute', 60],
];

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const formatRelativeTime = (createdAt) => {
    const diff = Math.floor(Date.now() / 1000) - createdAt;

    for (const [unit, seconds] of TIME_UNIT) {
        const amount = Math.floor(diff / seconds);
        if (amount > 0) return `${amount} ${unit}${amount > 1 ? 's' : ''} ago`;
    }

    return 'just now';
};

export function initAnilist() {
    const root = document.querySelector('[data-anilist-root]');
    if (!root) return;

    const query = `query {
        Page(page: 1, perPage: 4) {
            activities(userId: ${root.dataset.anilistId}, sort: ID_DESC) {
                ... on ListActivity {
                    createdAt
                    status
                    progress
                    media {
                        coverImage {
                            medium
                        }
                        title {
                            english
                            romaji
                        }
                        siteUrl
                    }
                }
            }
        }
    }`;

    fetch(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query }),
    })
        .then((response) => response.json())
        .then(({ data }) => {
            if (!data) return;

            const activities = data.Page.activities.filter((activity) => activity.media);

            activities.forEach((activity, index) => {
                const element = root.querySelectorAll('.activity')[index];
                const time = element.querySelector('time');
                const createdAt = new Date(activity.createdAt * 1000);

                element.href = activity.media.siteUrl;
                element.querySelector('.image').style.backgroundImage = `url(${activity.media.coverImage.medium})`;
                element.querySelector('.status').textContent = capitalize(`${activity.status}${activity.progress ? ` ${activity.progress}` : ''}`);
                element.querySelector('.title').textContent = activity.media.title.english ?? activity.media.title.romaji;
                time.textContent = formatRelativeTime(activity.createdAt);
                time.dateTime = createdAt.toISOString();
                time.title = createdAt.toLocaleString();
            });
        });
}
