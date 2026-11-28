import { initAnilist } from '@/scripts/anilist.js';
import { initClock } from '@/scripts/clock.js';
import { initDiscord } from '@/scripts/discord.js';
import { initScroll } from '@/scripts/scroll.js';
import { initScrollbar } from '@/scripts/scrollbar.js';

initScroll();
initScrollbar();
initClock();
initDiscord();
initAnilist();

document.querySelectorAll('.overflow').forEach((element) => {
    element.addEventListener('mouseenter', () => {
        if (element.scrollWidth > element.clientWidth) element.title = element.textContent.trim();
    });
});
