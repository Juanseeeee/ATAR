'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { atarApi } from '@/lib/atar-api';

/**
 * "¿Olvidaste tu contraseña?": pide el email y manda un link para elegir una
 * nueva. El mensaje final es el mismo exista o no la cuenta.
 */
export default function RecoverPasswordPage() {
  return (
    <Suspense fallback={null}>
      <RecoverPasswordForm />
    </Suspense>
  );
}

function RecoverPasswordForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError('Ingresá tu email.');
      return;
    }
    setSubmitting(true);
    try {
      await atarApi.requestPasswordReset(normalized);
      setSentTo(normalized);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'No pudimos enviar el link. Probá de nuevo.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-[24px] border border-slate-200 bg-white p-7 shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
        <div className="flex items-center gap-2.5">
          <Image alt="ATAR" height={28} src="/logoatar.png" width={28} />
          <span className="text-lg font-semibold tracking-tight text-slate-950">ATAR</span>
        </div>

        {sentTo ? (
          <div className="mt-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
                <path d="M4 6h16v12H4z M4 7l8 6 8-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
              </svg>
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-950">Revisá tu email</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Si <strong>{sentTo}</strong> tiene una cuenta en ATAR, te enviamos un link para elegir una nueva contraseña. Vence en 1
              hora.
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              ¿No te llegó? Revisá la carpeta de spam o promociones. Podés pedir otro link en un minuto.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link className="inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white" href="/acceso">
                Volver a iniciar sesión
              </Link>
              <button
                className="inline-flex h-11 items-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 transition hover:border-slate-400"
                onClick={() => setSentTo(null)}
                type="button"
              >
                Usar otro email
              </button>
            </div>
          </div>
        ) : (
          <form className="mt-6 space-y-3" onSubmit={(e) => void handleSubmit(e)}>
            <div>
              <h1 className="text-[22px] font-bold leading-tight text-slate-950">¿Olvidaste tu contraseña?</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Ingresá el email con el que entrás a ATAR y te mandamos un link para elegir una nueva.
              </p>
            </div>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
              <span>Email</span>
              <input
                autoComplete="email"
                autoFocus
                className="h-11 w-full rounded-[14px] border border-slate-200 bg-white px-4 text-sm text-slate-950 outline-none transition focus:border-indigo-500"
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@empresa.com"
                required
                type="email"
                value={email}
              />
            </label>
            {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p> : null}
            <button
              className="h-11 w-full rounded-xl bg-indigo-600 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting ? 'Enviando…' : 'Enviarme el link'}
            </button>
            <Link className="block text-center text-xs font-semibold text-slate-500 hover:text-slate-700" href="/acceso">
              Volver a iniciar sesión
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}
