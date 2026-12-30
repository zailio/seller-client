// Reads a USB barcode scanner without any text field.
//
// Scanners in keyboard (HID) mode "type" the code very fast and end it with Enter (or
// Tab). While VMS is open, every key press goes into a buffer; Enter / Tab — or a short
// pause, for scanners set to send no suffix — ends the code. Key presses meant for a
// focused text field, and shortcuts (Ctrl / ⌘ / Alt), are left alone.
//
// Plain JS (no React) so node --test can drive it with fake key events.

const typingInField = (target) => {
    if (!target || typeof target !== 'object') return false;
    const tag = String(target.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
};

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
        if (e.defaultPrevented || e.isComposing) return false;
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        if (typingInField(e.target)) return false;
        if (e.key === 'Enter' || e.key === 'Tab') {
            if (!buffer) return false;
            flush();
            return true;
        }
        if (typeof e.key !== 'string' || e.key.length !== 1 || e.key.charCodeAt(0) < 0x20) return false;
        // a lone Space still presses the focused button (codes never start with one)
        if (e.key === ' ' && !buffer) return false;
        buffer += e.key;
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
