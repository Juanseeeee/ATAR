'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { atarApi, type SellerInvitationInfo } from '@/lib/atar-api';
import { getDefaultDashboardPath } from '@/lib/session';

/**
 * Link de alta del vendedor: su empresa lo dio de alta y acá elige su
 * contraseña. Al confirmar queda con la sesión iniciada.
 */
export default function SellerInvitationPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params.token === 'string' ? params.token : '';
  const router = useRouter();
  const { signIn } = useAuth();
  const [info, setInfo] = useState<SellerInvitationInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getSellerInvitation(token)
      .then((result) => {
        if (!cancelled) setInfo(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error && err.message ? err.message : 'Este link no es válido.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La contraseña tiene que tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await atarApi.acceptSellerInvitation(token, password);
      signIn(response);
      router.replace(getDefaultDashboardPath(response.user));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'No pudimos activar tu cuenta.');
      setSubmitting(false);
    }
  }

  const inputClass =
    'h-11 w-full rounded-[14px] border border-slate-200 bg-white px-4 text-sm text-slate-950 outline-none transition focus:border-indigo-500';

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-[24px] border border-slate-200 bg-white p-7 shadow-[0_20px_50px_rgba(15,23,42,0.08)]">
        <div className="flex items-center gap-2.5">
          <Image alt="ATAR" height={28} src="/logoatar.png" width={28} />
          <span className="text-lg font-semibold tracking-tight text-slate-950">ATAR</span>
        </div>

        {loadError ? (
          <div className="mt-6">
            <h1 className="text-xl font-bold text-slate-950">No pudimos abrir tu invitación</h1>
            <p className="mt-2 text-sm text-slate-600">{loadError}</p>
            <Link className="mt-5 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white" href="/acceso">
              Ir a iniciar sesión
            </Link>
          </div>
        ) : !info ? (
          <p className="mt-6 text-sm text-slate-500">Cargando tu invitación…</p>
        ) : (
          <form className="mt-6 space-y-3" onSubmit={(e) => void handleSubmit(e)}>
            <div>
              <h1 className="text-[22px] font-bold leading-tight text-slate-950">¡Hola, {info.firstName}!</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                <strong>{info.companyName}</strong> te dio de alta como vendedor. Creá tu contraseña para empezar a atender a sus
                clientes.
              </p>
            </div>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
              <span>Email</span>
              <input className={`${inputClass} bg-slate-50 text-slate-500`} disabled value={info.email} />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
              <span>Contraseña</span>
              <input
                autoComplete="new-password"
                className={inputClass}
                minLength={8}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
              <span>Repetí la contraseña</span>
              <input
                autoComplete="new-password"
                className={inputClass}
                onChange={(e) => setConfirm(e.target.value)}
                required
                type={showPassword ? 'text' : 'password'}
                value={confirm}
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} type="checkbox" />
              Mostrar contraseña
            </label>
            {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p> : null}
            <button
              className="h-11 w-full rounded-xl bg-indigo-600 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting ? 'Activando tu cuenta…' : 'Crear contraseña y entrar'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
