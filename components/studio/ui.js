'use client';

import { useCallback, useEffect, useRef, useState, createContext, useContext } from 'react';
import { MdClose } from 'react-icons/md';
import st from './studio.module.css';

export function Spinner() {
  return <span className={st.spinner} aria-hidden="true" />;
}

export function Modal({ open, title, children, footer, onClose, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    ref.current?.querySelector('button, [href], input, select, textarea')?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onClose?.(); } };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [open, busy, onClose]);
  if (!open) return null;
  return (
    <div className={st.modalOverlay} data-studio-ui="" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose?.()}>
      <div className={st.modal} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className={st.modalHead}>
          <strong>{title}</strong>
          <button type="button" className={st.iconBtn} onClick={onClose} disabled={busy} aria-label="Close"><MdClose /></button>
        </div>
        <div className={st.modalBody}>{children}</div>
        {footer && <div className={st.modalFoot}>{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'OK', onConfirm, onCancel }) {
  return (
    <Modal open={open} title={title} onClose={onCancel} footer={<><button type="button" className={st.btn} onClick={onCancel}>Cancel</button><button type="button" className={`${st.btn} ${st.dangerBtn}`} onClick={onConfirm}>{confirmLabel}</button></>}>
      {message}
    </Modal>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, kind = 'info', action = null) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-2), { id, message, kind, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className={st.toasts} role="status" aria-live="polite" data-studio-ui="">
        {toasts.map((t) => (
          <div key={t.id} className={`${st.toast} ${t.kind === 'error' ? st.toastError : ''}`}>
            <span>{t.message}</span>
            {t.action && <button type="button" onClick={() => { t.action.onClick(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
