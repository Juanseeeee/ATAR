'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';

const NOTICE_KEY = 'atar:cookie-notice';
const NOTICE_VERSION = '1';
const CHANGE_EVENT = 'atar:cookie-notice-change';

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readSeen() {
  try {
    return window.localStorage.getItem(NOTICE_KEY) === NOTICE_VERSION;
  } catch {
    // Almacenamiento bloqueado: no insistir con el aviso.
    return true;
  }
}

/**
 * Aviso informativo de cookies. ATAR solo usa almacenamiento esencial, así que
 * no pide consentimiento: informa una vez y enlaza la política. Si algún día
 * se suman cookies no esenciales, subir NOTICE_VERSION y pedir consentimiento.
 */
export default function CookieNotice() {
  // En el servidor se asume "visto" para no mostrar el aviso antes de leer el navegador.
  const seen = useSyncExternalStore(subscribe, readSeen, () => true);
  if (seen) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(NOTICE_KEY, NOTICE_VERSION);
    } catch {
      // Sin almacenamiento disponible el aviso igual se cierra en esta vista.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <div
      aria-label="Aviso de cookies"
      className="fixed bottom-3 left-3 right-20 z-[60] rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_18px_50px_rgba(15,23,42,0.18)] sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-sm"
      role="region"
    >
      <p className="text-[13px] leading-5 text-slate-700">
        ATAR solo usa almacenamiento esencial del navegador para funcionar, como mantener tu sesión iniciada. No usamos cookies de
        publicidad ni de seguimiento.{' '}
        <Link className="font-semibold text-indigo-600 hover:text-indigo-500" href="/legal/cookies">
          Más información
        </Link>
      </p>
      <button
        className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-slate-950 text-xs font-semibold text-white transition hover:bg-slate-800 sm:w-auto sm:px-5"
        onClick={dismiss}
        type="button"
      >
        Entendido
      </button>
    </div>
  );
}
