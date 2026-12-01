import React, { useEffect, useRef, useState } from 'react';

export interface CookieConsentState {
  decided: boolean;
  necessary: true;
  preferences: boolean;
}

const COOKIE_NAME = 'aulanexo_cookie_consent';
const STORAGE_KEY = 'aulanexo_cookie_consent_v1';

export function readCookieConsent(): CookieConsentState {
  try {
    const cookieMatch = document.cookie
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE_NAME}=`));
    if (cookieMatch) {
      const raw = decodeURIComponent(cookieMatch.slice(COOKIE_NAME.length + 1));
      const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
      return {
        decided: true,
        necessary: true,
        preferences: Boolean(parsed.preferences),
      };
    }
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<CookieConsentState>;
      if (parsed && parsed.decided) {
        return {
          decided: true,
          necessary: true,
          preferences: Boolean(parsed.preferences),
        };
      }
    }
  } catch {
    // Ignore storage/cookie restrictions
  }
  return { decided: false, necessary: true, preferences: true };
}

export function saveCookieConsent(preferences: boolean): CookieConsentState {
  const next: CookieConsentState = {
    decided: true,
    necessary: true,
    preferences,
  };
  try {
    const payload = JSON.stringify(next);
    const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(payload)}; Max-Age=15552000; Path=/; SameSite=Lax${secureAttr}`;
    localStorage.setItem(STORAGE_KEY, payload);
  } catch {
    // Ignore storage/cookie restrictions
  }
  return next;
}

interface CookiePreferencesModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (state: CookieConsentState) => void;
}

export const CookiePreferencesModal: React.FC<CookiePreferencesModalProps> = ({
  open,
  onClose,
  onSaved,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [prefEnabled, setPrefEnabled] = useState<boolean>(() => readCookieConsent().preferences);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setPrefEnabled(readCookieConsent().preferences);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const applyAndClose = (preferences: boolean) => {
    const saved = saveCookieConsent(preferences);
    onSaved?.(saved);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-modal="true"
      aria-labelledby="cookie-prefs-title"
      className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-lg w-full backdrop:bg-light-inverse-surface/40 m-auto text-light-on-surface"
    >
      <header className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 id="cookie-prefs-title" className="font-title text-title-lg text-light-on-surface">
            Preferencias de cookies
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Puedes aceptar, rechazar o ajustar las cookies no esenciales en cualquier momento.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar preferencias de cookies"
          className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            close
          </span>
        </button>
      </header>

      <div className="flex flex-col gap-3 my-4">
        <div className="p-3.5 rounded-md border border-light-outline-variant/60 bg-light-surface-container-low/60 flex items-start justify-between gap-3">
          <div>
            <p className="font-label text-label-md text-light-on-surface">
              Cookies necesarias (siempre activas)
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Indispensables para mantener la sesión, verificar solicitudes y aplicar medidas de seguridad.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
            Activas
          </span>
        </div>

        <label className="p-3.5 rounded-md border border-light-outline-variant/60 bg-light-surface-container-lowest flex items-start justify-between gap-3 cursor-pointer">
          <div>
            <span className="font-label text-label-md text-light-on-surface block">
              Cookies de preferencias
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant block mt-0.5">
              Recuerdan idioma, visualización y preferencias de la interfaz. Si se rechazan, algunas preferencias podrían no conservarse.
            </span>
          </div>
          <input
            type="checkbox"
            checked={prefEnabled}
            onChange={(e) => setPrefEnabled(e.target.checked)}
            className="mt-1 h-4 w-4 accent-light-primary shrink-0"
          />
        </label>

        <div className="p-3.5 rounded-md border border-light-outline-variant/50 bg-light-surface-container-low/40 flex items-start justify-between gap-3">
          <div>
            <p className="font-label text-label-md text-light-on-surface">
              Cookies analíticas y de terceros
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Actualmente AulaNexo no utiliza cookies analíticas, publicitarias ni de seguimiento de terceros.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm shrink-0">
            No usadas
          </span>
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-light-outline-variant/50">
        <button
          type="button"
          onClick={() => applyAndClose(false)}
          className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
        >
          Rechazar opcionales
        </button>
        <button
          type="button"
          onClick={() => applyAndClose(true)}
          className="px-3.5 py-2 rounded border border-light-primary/40 bg-light-primary-container/50 font-label text-label-md text-light-primary hover:bg-light-primary-container"
        >
          Aceptar todas
        </button>
        <button
          type="button"
          onClick={() => applyAndClose(prefEnabled)}
          className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-tertiary"
        >
          Guardar preferencias
        </button>
      </footer>
    </dialog>
  );
};
