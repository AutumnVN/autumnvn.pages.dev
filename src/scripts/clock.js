export function initClock() {
    const root = document.querySelector('[data-clock-root]');
    const timezone = document.body.dataset.timezone;

    if (!root || !timezone) return;

    const el = (selector) => root.querySelector(selector);
    const hourHand = el('.hour-hand');
    const minuteHand = el('.minute-hand');
    const secondHand = el('.second-hand');
    const date = el('.date');
    const dateContainer = el('.date-container');
    const hour = el('.hour');
    const minute = el('.minute');
    const second = el('.second');
    const timeContainer = el('.time-container');
    const timezoneDiff = el('.timezone-diff');
    const utcOffset = el('.utc-offset');

    const visitTime = new Date().setSeconds(0, 0);

    const padZero = (n) => `${n}`.padStart(2, '0');

    const formatTimezone = (diff) => {
        const h = Math.floor(Math.abs(diff));
        const m = Math.abs((diff % 1) * 60);
        return `${diff < 0 ? '-' : ''}${h}h${m ? ` ${m}m` : ''}`;
    };

    const tick = () => {
        const now = Date.now();
        const [month, day, year, hourValue, minuteValue, secondValue] = new Date(now)
            .toLocaleString('en-US', { timeZone: timezone, hour12: false })
            .match(/\d+/g)
            .map(Number);
        const hourOffset = -new Date().getTimezoneOffset() / 60;
        const utcTime = new Date(now - (now % 1000) - hourOffset * 60 * 60 * 1000);
        const timezoneOffset = (new Date(year, month - 1, day, hourValue, minuteValue, secondValue) - utcTime) / 1000 / 60 / 60;
        const diff = timezoneOffset - hourOffset;
        const myTime = new Date(now + diff * 60 * 60 * 1000);
        const offset = `${timezoneOffset >= 0 ? '+' : ''}${Math.floor(timezoneOffset)}:${((timezoneOffset % 1) * 60).toString().padStart(2, '0')}`;

        hourHand.style.transform = `rotate(${((hourValue % 12) / 12) * 360 + (minuteValue / 60) * 30 + (secondValue / 60 / 60) * 30}deg)`;
        minuteHand.style.transform = `rotate(${(minuteValue / 60) * 360 + (secondValue / 60) * 6}deg)`;
        secondHand.style.transform = `rotate(${360 * Math.floor((now - visitTime) / 60 / 1000) + (secondValue / 60) * 360}deg)`;

        date.textContent = myTime.toLocaleDateString();
        dateContainer.setAttribute('datetime', myTime.toISOString().split('T')[0]);
        hour.textContent = padZero(hourValue);
        minute.textContent = padZero(minuteValue);
        second.textContent = padZero(secondValue);
        timeContainer.setAttribute('datetime', myTime.toISOString().split('T')[1].split('.')[0]);
        timezoneDiff.textContent = diff === 0 ? 'same time' : diff > 0 ? `${formatTimezone(diff)} ahead` : `${formatTimezone(-diff)} behind`;
        utcOffset.textContent = ` / UTC ${offset}`;
        utcOffset.setAttribute('datetime', offset);

        setTimeout(tick, 1000 - (now % 1000));
    };

    tick();
}
