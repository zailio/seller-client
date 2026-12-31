// Reads a USB barcode scanner without any text field.
//
// Scanners in keyboard (HID) mode "type" the code very fast and end it with Enter (or
// Tab). While VMS is open, every key press goes into a buffer; Enter / Tab — or a short
// pause, for scanners set to send no suffix — ends the code. Key presses meant for a
// focused text field, and shortcuts (Ctrl / ⌘ / Alt), are left alone.
//
// Laptops add a few traps, handled here:
//  - the camera <select> / zoom slider keeps the focus after a click: the scan still counts
//    (and the dropdown does not jump to another camera);
//  - no numeric keypad: with NumLock off a scanner's keypad digits arrive as End / ↓ / …;
//  - an input language (IME) turned on: keys arrive as "Process";
//  - AltGr on some layouts reports Ctrl + Alt.
// Scanners in USB-COM (serial) mode do not type at all: see createSerialScanner.
//
// Plain JS (no React) so node --test can drive it with fake key events.

const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'number', 'tel', 'url', 'password']);

const typingInField = (target) => {
    if (!target || typeof target !== 'object') return false;
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') return TEXT_INPUTS.has(String(target.type || '').toLowerCase());
    return Boolean(target.isContentEditable);
};

const modifier = (e, name) => (typeof e.getModifierState === 'function' ? e.getModifierState(name) : false);

/** The character a key press stands for, or '' when it is not one. */
export function keyChar(e) {
    const code = String(e.code || '');
    // keypad digits whatever NumLock says (a laptop has no NumLock light to check)
    const pad = /^Numpad(\d)$/.exec(code);
    if (pad) return pad[1];
    const key = typeof e.key === 'string' ? e.key : '';
    if (key.length === 1 && key.charCodeAt(0) >= 0x20) return key;
    // an input language is on: read the physical key instead
    if (key === 'Process' || key === 'Unidentified' || key === '') {
        const letter = /^Key([A-Z])$/.exec(code);
        if (letter) return e.shiftKey ? letter[1] : letter[1].toLowerCase();
        const digit = /^Digit(\d)$/.exec(code);
        if (digit && !e.shiftKey) return digit[1];
        if (code === 'Minus' && !e.shiftKey) return '-';
        if (code === 'Slash' && !e.shiftKey) return '/';
        if (code === 'Period' && !e.shiftKey) return '.';
    }
    return '';
}

const isEnd = (e) => e.key === 'Enter' || e.key === 'Tab' || e.code === 'Enter' || e.code === 'NumpadEnter';

export function createScanCapture(onScan, { minLength = 3, idleMs = 250, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    let buffer = '';
    let timer = null;

    const flush = () => {
        if (timer) clearTimer(timer);
        timer = null;
        const code = buffer.trim();
        buffer = '';
        if (code.length >= minLength) onScan(code);
    };

    /** Returns true when the key was part of a scan (the caller then prevents its default). */
    const handleKey = (e) => {
        if (e.defaultPrevented) return false;
        const altGr = modifier(e, 'AltGraph');
        if ((e.ctrlKey || e.metaKey || e.altKey) && !altGr) return false;
        if (typingInField(e.target)) return false;
        if (isEnd(e)) {
            if (!buffer) return false;
            flush();
            return true;
        }
        const c = keyChar(e);
        if (!c) return false;
        // a lone Space still presses the focused button (codes never start with one)
        if (c === ' ' && !buffer) return false;
        buffer += c;
        if (timer) clearTimer(timer);
        timer = setTimer(flush, idleMs);
        return true;
    };

    return {
        handleKey,
        clear() {
            if (timer) clearTimer(timer);
            timer = null;
            buffer = '';
        },
    };
}

/* ───────── USB-COM (serial) scanners ───────── */

export const serialSupported = () => typeof navigator !== 'undefined' && Boolean(navigator.serial?.requestPort);

/** Splits serial text into codes: each ends with CR and/or LF. */
export function createLineSplitter(onScan, { minLength = 3 } = {}) {
    let buffer = '';
    return (text) => {
        buffer += text;
        const parts = buffer.split(/\r\n|\r|\n/);
        buffer = parts.pop();
        for (const p of parts) {
            const code = p.trim();
            if (code.length >= minLength) onScan(code);
        }
    };
}

/**
 * Reads a scanner set to USB-COM / virtual COM (CDC) mode through Web Serial (Chrome,
 * Edge). `port` comes from navigator.serial.requestPort() (needs a click) or getPorts()
 * (already allowed before). Resolves when the port is open; onClose runs when it is
 * unplugged or closed.
 */
export async function createSerialScanner(port, onScan, { baudRate = 9600, onClose } = {}) {
    await port.open({ baudRate });
    const split = createLineSplitter(onScan);
    const decoder = new TextDecoder();
    let reader = null;
    let closed = false;

    const loop = async () => {
        try {
            while (!closed && port.readable) {
                reader = port.readable.getReader();
                try {
                    for (;;) {
                        const { value, done } = await reader.read();
                        if (done) break;
                        if (value) split(decoder.decode(value, { stream: true }));
                    }
                } finally {
                    reader.releaseLock();
                    reader = null;
                }
            }
        } catch { /* unplugged */ }
        if (!closed) {
            closed = true;
            try { await port.close(); } catch { /* already gone */ }
            onClose?.();
        }
    };
    loop();

    return {
        port,
        async close() {
            if (closed) return;
            closed = true;
            try { await reader?.cancel(); } catch { /* ignore */ }
            try { await port.close(); } catch { /* ignore */ }
            onClose?.();
        },
    };
}
