const bg = document.querySelector('.bg');
const arrow = document.querySelector('.arrow');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let ticking = false;

function update() {
    const y = window.scrollY;

    document.body.style.setProperty('--scroll', `${y / window.innerHeight}`);
    if (arrow) arrow.classList.toggle('is-hidden', y > 0);

    if (bg && !reduceMotion) {
        bg.style.setProperty('--tx', `${Math.sin(y / 900) * 14}px`);
        bg.style.setProperty('--ty', `${y * -0.045}px`);
    }

    ticking = false;
}

function request() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
}

export function initScroll() {
    update();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request, { passive: true });

    document.querySelector('.arrow svg')?.addEventListener('click', () => {
        const hero = document.querySelector('.hero');
        const target =
            window.innerWidth >= 880
                ? Math.min(0.25 * window.innerHeight + 30, hero.getBoundingClientRect().top + window.scrollY - 0.05 * window.innerHeight)
                : hero.offsetTop + hero.offsetHeight - (window.innerWidth - document.body.getBoundingClientRect().width) / 2;
        smoothScrollTo(target);
    });
}

function smoothScrollTo(target) {
    const { documentElement } = document;
    const start = documentElement.scrollTop;
    const startTime = performance.now();

    requestAnimationFrame(scroll);

    function scroll() {
        const time = Math.min(1, (performance.now() - startTime) / 200);
        const timeFunction = time * (2 - time);
        documentElement.scrollTop = timeFunction * (target - start) + start;
        if (time < 1) requestAnimationFrame(scroll);
    }
}
