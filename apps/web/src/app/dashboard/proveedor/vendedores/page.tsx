'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { useWorkspace } from '@/components/auth/workspace-provider';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { LoadingState } from '@/components/ui/spinner';
import { atarApi, type SellerInvitationResult, type TeamMemberRecord } from '@/lib/atar-api';

const card = 'rounded-[18px] border border-slate-300 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.07)]';
const input =
  'h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400';

function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short' }).format(new Date(value));
}

/** El link recién generado, para copiar o mandar por WhatsApp. */
type IssuedLink = { name: string; result: SellerInvitationResult };

/**
 * Vendedores de la empresa. El vendedor ya no se registra solo: el dueño lo da
 * de alta con su email y le llega un link para elegir su contraseña. Desde acá
 * se reenvía el link y se da de baja.
 */
export default function SellersPage() {
  const { session } = useAuth();
  const { isManager } = useWorkspace();
  const token = session?.accessToken ?? null;
  const [team, setTeam] = useState<TeamMemberRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '' });
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedLink | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getSupplierTeam(token)
      .then((result) => {
        if (!cancelled) setTeam(result);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorText(loadError, 'No pudimos cargar tus vendedores.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function reload() {
    if (!token) return;
    try {
      setTeam(await atarApi.getSupplierTeam(token));
    } catch (loadError) {
      setError(errorText(loadError, 'No pudimos actualizar la lista.'));
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    setIssued(null);
    try {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim().toLowerCase(),
      };
      const result = await atarApi.createSeller(payload, token);
      if (result.mode === 'added') {
        setNotice(`${payload.firstName} ya tenía cuenta en ATAR: lo sumamos a tu equipo y le avisamos.`);
      } else {
        setIssued({ name: `${payload.firstName} ${payload.lastName}`.trim(), result });
      }
      setForm({ firstName: '', lastName: '', email: '' });
      await reload();
    } catch (createError) {
      setError(errorText(createError, 'No pudimos dar de alta al vendedor.'));
    } finally {
      setCreating(false);
    }
  }

  async function resend(member: TeamMemberRecord) {
    if (!token) return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      const result = await atarApi.resendSellerInvitation(member.id, token);
      setIssued({ name: member.name, result });
      await reload();
    } catch (resendError) {
      setError(errorText(resendError, 'No pudimos generar un link nuevo.'));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(member: TeamMemberRecord) {
    if (!token) return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      await atarApi.removeTeamMember(member.id, token);
      setConfirmRemoveId(null);
      if (issued?.result.userId === member.id) setIssued(null);
      setNotice(`${member.name} ya no forma parte de tu equipo. Sus pedidos asignados vuelven a la bandeja sin asignar.`);
      await reload();
    } catch (removeError) {
      setError(errorText(removeError, 'No pudimos dar de baja al vendedor.'));
    } finally {
      setBusyId(null);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const sellers = (team ?? []).filter((member) => !member.isManager);
  const managers = (team ?? []).filter((member) => member.isManager);

  return (
    <SupplierDashboardShell searchPlaceholder="Buscar clientes u operaciones..." session={session}>
      <div>
        <p className="hidden text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500 sm:block">Tu empresa</p>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:mt-1 sm:text-[36px]">Vendedores</h1>
        <p className="mt-1 text-[13px] text-slate-500 sm:mt-0.5 sm:text-[15px]">
          Dá de alta a tu equipo de ventas. Cada vendedor recibe un link para crear su contraseña y atiende a sus propios clientes.
        </p>
      </div>

      {!isManager ? (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Solo el dueño de la empresa puede gestionar a los vendedores.
        </p>
      ) : (
        <>
          {error ? (
            <p className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>
          ) : null}
          {notice ? (
            <p className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</p>
          ) : null}

          {issued?.result.inviteUrl ? (
            <section className="mt-5 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
              <p className="text-sm font-semibold text-indigo-900">Link de alta para {issued.name}</p>
              <p className="mt-1 text-xs text-indigo-800">
                {issued.result.emailSent
                  ? 'Se lo mandamos por email. También podés copiarlo y enviárselo por WhatsApp.'
                  : 'Copialo y mandáselo (por ejemplo, por WhatsApp). Con ese link elige su contraseña.'}{' '}
                {issued.result.expiresAt ? `Vence el ${formatDate(issued.result.expiresAt)}.` : ''}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input className={`${input} font-mono text-xs`} onFocus={(e) => e.target.select()} readOnly value={issued.result.inviteUrl} />
                <button
                  className="h-11 shrink-0 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-500"
                  onClick={() => void copyLink(issued.result.inviteUrl!)}
                  type="button"
                >
                  {copied ? '¡Copiado!' : 'Copiar link'}
                </button>
                <a
                  className="flex h-11 shrink-0 items-center justify-center rounded-xl border border-emerald-300 bg-white px-4 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
                  href={`https://wa.me/?text=${encodeURIComponent(`Hola ${issued.name.split(' ')[0]}! Te di de alta como vendedor en ATAR. Creá tu contraseña acá: ${issued.result.inviteUrl}`)}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  WhatsApp
                </a>
              </div>
            </section>
          ) : null}

          <section className={`${card} mt-6 p-5`}>
            <h2 className="text-base font-semibold text-slate-950">Dar de alta un vendedor</h2>
            <form className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto]" onSubmit={(e) => void handleCreate(e)}>
              <input
                className={input}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                placeholder="Nombre"
                required
                value={form.firstName}
              />
              <input
                className={input}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                placeholder="Apellido"
                required
                value={form.lastName}
              />
              <input
                className={input}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="email@delvendedor.com"
                required
                type="email"
                value={form.email}
              />
              <button
                className="h-11 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                disabled={creating}
                type="submit"
              >
                {creating ? 'Creando...' : 'Crear cuenta'}
              </button>
            </form>
            <p className="mt-2 text-xs text-slate-500">
              Si el email ya tiene cuenta en ATAR (por ejemplo, vende para otra empresa), lo sumamos a tu equipo directamente.
            </p>
          </section>

          <section className={`${card} mt-6 overflow-hidden`}>
            <p className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-900">
              Tu equipo de ventas {team ? `(${sellers.length})` : ''}
            </p>
            {loading && token ? (
              <div className="p-6">
                <LoadingState label="Cargando vendedores..." />
              </div>
            ) : sellers.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Todavía no diste de alta a ningún vendedor.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {sellers.map((member) => {
                  const pending = member.status === 'INVITED';
                  const expired = Boolean(member.invitation?.expired);
                  return (
                    <li key={member.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                          {member.name}
                          {pending ? (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                expired ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {expired
                                ? 'Link vencido'
                                : member.invitation
                                  ? `Invitación pendiente · vence ${formatDate(member.invitation.expiresAt)}`
                                  : 'Pendiente de activar'}
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Activo</span>
                          )}
                        </p>
                        <p className="truncate text-sm text-slate-500">{member.email}</p>
                        {!pending ? (
                          <p className="mt-0.5 text-xs text-slate-400">
                            {member.assigned} pedidos asignados · {member.won} ventas ganadas
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!pending ? (
                          <Link
                            className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold leading-9 text-slate-700 hover:bg-slate-50"
                            href={`/dashboard/proveedor/equipo/${member.id}`}
                          >
                            Ver desempeño
                          </Link>
                        ) : (
                          <button
                            className="h-9 rounded-lg border border-indigo-300 bg-indigo-50 px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                            disabled={busyId !== null}
                            onClick={() => void resend(member)}
                            type="button"
                          >
                            {busyId === member.id ? 'Generando...' : 'Nuevo link'}
                          </button>
                        )}
                        {confirmRemoveId === member.id ? (
                          <>
                            <button
                              className="h-9 rounded-lg bg-rose-600 px-3 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                              disabled={busyId !== null}
                              onClick={() => void remove(member)}
                              type="button"
                            >
                              {busyId === member.id ? 'Quitando...' : 'Sí, dar de baja'}
                            </button>
                            <button
                              className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                              onClick={() => setConfirmRemoveId(null)}
                              type="button"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            className="h-9 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                            onClick={() => setConfirmRemoveId(member.id)}
                            type="button"
                          >
                            Dar de baja
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {managers.length > 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              Administran la empresa: {managers.map((m) => m.name).join(', ')}.
            </p>
          ) : null}
        </>
      )}
    </SupplierDashboardShell>
  );
}
