// VMS hint sounds, so the packer hears without looking (same files as the seller app,
// ../sellers assets/voices → public/sounds/vms):
//   scanFound         scan_found.wav (short chirp) — a scan fetched its order from the server
//   scanError         scan_error.wav (low double buzz) — a scan failed or was rejected
//   recordingStarted  recording_start.wav (one beep) — the camera really started recording
//   recordingEnded    recording_end.wav (double beep) — the finishing scan stopped it
// Replace the files (same names) with any sound or voice. Phones also vibrate. Never throws.

const FILES = {
    found: '/sounds/vms/scan_found.wav',
    error: '/sounds/vms/scan_error.wav',
    start: '/sounds/vms/recording_start.wav',
    end: '/sounds/vms/recording_end.wav',
};

/** How long the found chirp lasts: the start beep waits for it. */
const FOUND_MS = 220;

let cache = null;
let foundAt = 0;

const audio = () => {
    if (typeof Audio === 'undefined') return null;
    if (!cache) {
        cache = {};
        Object.entries(FILES).forEach(([k, src]) => {
            try {
                const a = new Audio(src);
                a.preload = 'auto';
                cache[k] = a;
            } catch (_) { /* no audio */ }
        });
    }
    return cache;
};

const vibrate = (p) => {
    try { navigator.vibrate?.(p); } catch (_) { /* not supported */ }
};

async function play(k) {
    const a = audio()?.[k];
    if (!a) return;
    try {
        a.currentTime = 0;
        await a.play();
    } catch (_) { /* autoplay blocked until the first click / key press */ }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const HintSound = {
    /** Loads the sounds so the first one plays without delay. */
    preload() { audio(); },
    scanFound() {
        foundAt = Date.now();
        vibrate(15);
        return play('found');
    },
    scanError() {
        vibrate([60, 60, 60]);
        return play('error');
    },
    async recordingStarted() {
        // right after the found chirp: let it finish so both are heard
        const left = FOUND_MS - (Date.now() - foundAt);
        if (left > 0) await wait(left);
        vibrate(40);
        return play('start');
    },
    recordingEnded() {
        vibrate([40, 200, 40]); // two buzzes, like the two beeps
        return play('end');
    },
};
