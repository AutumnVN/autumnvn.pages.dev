function createScrollbar() {
    const scrollbar = document.createElement('div');
    scrollbar.className = 'scrollbar';

    const track = document.createElement('div');
    track.className = 'track';

    const thumb = document.createElement('div');
    thumb.className = 'thumb';

    track.append(thumb);
    scrollbar.append(track);
    document.body.append(scrollbar);

    return { scrollbar, track, thumb };
}

export function initScrollbar() {
    const { scrollbar, track, thumb } = createScrollbar();

    let viewport = 0;
    let scrollable = 0;
    let ratio = 1;

    function measure() {
        viewport = window.innerHeight;
        scrollable = Math.max(0, document.documentElement.scrollHeight - viewport);
        ratio = viewport / (viewport + scrollable);

        scrollbar.hidden = scrollable === 0;
        thumb.style.height = `${(ratio * 100).toFixed(3)}%`;
        render();
    }

    function render() {
        if (scrollable === 0) return;

        const progress = document.documentElement.scrollTop / scrollable;
        thumb.style.transform = `translateY(${(100 * (1 / ratio - 1) * progress).toFixed(3)}%)`;
    }

    let drag = null;

    thumb.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || !event.isPrimary) return;

        const travel = track.clientHeight - thumb.clientHeight;
        if (travel <= 0) return;

        drag = {
            pointerId: event.pointerId,
            startY: event.clientY,
            startScroll: document.documentElement.scrollTop,
            travel,
            scrollable,
        };

        thumb.setPointerCapture(event.pointerId);
        event.preventDefault();
    });

    thumb.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;

        const delta = ((event.clientY - drag.startY) / drag.travel) * drag.scrollable;
        document.documentElement.scrollTop = drag.startScroll + delta;
    });

    const endDrag = () => {
        drag = null;
    };

    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);
    thumb.addEventListener('lostpointercapture', endDrag);

    measure();
    window.addEventListener('scroll', render, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    new ResizeObserver(measure).observe(document.documentElement);
}
