'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DocumentPdfButton } from '@/components/documents/document-pdf-button';
import {
  atarApi,
  type SellerAssignRecord,
  type SellerDocumentRecord,
  type SellerFollowUpRecord,
  type SellerInviteRecord,
  type SellerNoteRecord,
  type SellerPayCommissionsRecord,
  type SellerPriceUpdateRecord,
  type SellerRepresentationRecord,
} from '@/lib/atar-api';

/**
 * Tarjetas de las acciones que ATARIA de ventas deja listas: el vendedor o el
 * dueño las revisa y confirma con un toque. Cada una usa el endpoint de
 * siempre, con sus permisos; al terminar avisa con `onDone` (ATARIA lo dice).
 */

const BASE = '/dashboard/proveedor';
const box = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_10px_30px_-20px_rgba(15,23,42,0.35)]';
const eyebrow = 'text-[12px] font-bold uppercase tracking-[0.12em] text-indigo-600';
const primary =
  'inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60';
const secondary =
  'inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60';
const doneBadge = 'inline-flex h-10 items-center rounded-xl bg-emerald-50 px-4 text-[14px] font-semibold text-emerald-700';
const input =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[14px] text-slate-900 outline-none focus:border-indigo-500 disabled:bg-slate-50';

type State = 'idle' | 'sending' | 'done';

function message(caught: unknown, fallback: string) {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

/** Corre la acción con su estado (enviando / listo / error). */
function useAction() {
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, fallback: string) {
    if (state !== 'idle') return false;
    setState('sending');
    setError(null);
    try {
      await action();
      setState('done');
      return true;
    } catch (caught) {
      setState('idle');
      setError(message(caught, fallback));
      return false;
    }
  }
  return { state, error, run };
}

function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-[12.5px] font-medium text-rose-600">{error}</p> : null;
}

/** Seguimiento de una cotización: el mensaje va al chat de esa cotización. */
export function FollowUpCard({ item, token, onDone }: { item: SellerFollowUpRecord; token: string; onDone: (text: string) => void }) {
  const [body, setBody] = useState(item.message);
  const { state, error, run } = useAction();
  async function send() {
    const ok = await run(async () => {
      const conversation = await atarApi.getOrCreateQuoteConversation(item.quoteId, token);
      await atarApi.sendConversationMessage(conversation.id, { body: body.trim() }, token);
    }, 'No se pudo mandar el mensaje. Probá de nuevo.');
    if (ok) onDone(`Listo, le escribí a ${item.buyerCompanyName}. Te aviso cuando responda.`);
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Seguimiento de cotización</p>
      <p className="mt-1 break-words text-[15px] font-bold text-slate-950">{item.title}</p>
      <p className="text-[13px] text-slate-500">Para {item.buyerCompanyName}</p>
      <textarea className={`${input} mt-3 resize-none`} disabled={state !== 'idle'} onChange={(event) => setBody(event.target.value)} rows={4} value={body} />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/solicitudes/${item.requestId}`}>
          Ver cotización
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Mensaje enviado</span>
        ) : (
          <button className={primary} disabled={!body.trim() || state === 'sending'} onClick={() => void send()} type="button">
            {state === 'sending' ? 'Enviando…' : 'Enviar'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

export function DocumentCard({ document }: { document: SellerDocumentRecord }) {
  return (
    <div className={`${box} flex flex-wrap items-center gap-3`}>
      <span className="min-w-0 flex-1">
        <span className={`block ${eyebrow}`}>{document.label}</span>
        <span className="block break-words text-[14.5px] font-semibold text-slate-900">{document.title}</span>
      </span>
      <DocumentPdfButton id={document.id} kind={document.kind} label="Abrir PDF" variant="solid" />
    </div>
  );
}

/** Nota privada sobre un cliente (solo la ve quien la escribe). */
export function NoteCard({ note, token, onDone }: { note: SellerNoteRecord; token: string; onDone: (text: string) => void }) {
  const [body, setBody] = useState(note.text);
  const { state, error, run } = useAction();
  async function save() {
    const ok = await run(() => atarApi.addCustomerNote(note.buyerCompanyId, body.trim(), token), 'No se pudo guardar la nota. Probá de nuevo.');
    if (ok) onDone(`Listo, lo anoté en la ficha de ${note.buyerCompanyName}.`);
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Nota del cliente</p>
      <p className="mt-1 break-words text-[15px] font-bold text-slate-950">{note.buyerCompanyName}</p>
      <textarea className={`${input} mt-3 resize-none`} disabled={state !== 'idle'} onChange={(event) => setBody(event.target.value)} rows={3} value={body} />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/clientes`}>
          Ver clientes
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Nota guardada</span>
        ) : (
          <button className={primary} disabled={!body.trim() || state === 'sending'} onClick={() => void save()} type="button">
            {state === 'sending' ? 'Guardando…' : 'Guardar'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

export function AssignCard({ assign, token, onDone }: { assign: SellerAssignRecord; token: string; onDone: (text: string) => void }) {
  const { state, error, run } = useAction();
  async function confirm() {
    const ok = await run(() => atarApi.assignRequest(assign.requestId, { sellerUserId: assign.sellerUserId }, token), 'No se pudo asignar. Probá de nuevo.');
    if (ok) onDone(`Listo, «${assign.title}» quedó asignada a ${assign.sellerName}. Ya le avisé.`);
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Asignar solicitud</p>
      <p className="mt-1 break-words text-[15px] font-bold text-slate-950">{assign.title}</p>
      <p className="text-[13px] text-slate-500">
        {assign.buyerCompanyName} → <strong className="text-slate-800">{assign.sellerName}</strong>
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/solicitudes/${assign.requestId}`}>
          Ver solicitud
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Asignada</span>
        ) : (
          <button className={primary} disabled={state === 'sending'} onClick={() => void confirm()} type="button">
            {state === 'sending' ? 'Asignando…' : 'Asignar'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

/** Comisiones pendientes de un vendedor: se marcan pagadas todas juntas. */
export function PayCommissionsCard({ pay, token, onDone }: { pay: SellerPayCommissionsRecord; token: string; onDone: (text: string) => void }) {
  const [paid, setPaid] = useState(0);
  const { state, error, run } = useAction();
  async function confirm() {
    let count = paid;
    const ok = await run(async () => {
      for (const item of pay.items.slice(count)) {
        await atarApi.markSellerCommissionPaid(item.id, token);
        count += 1;
        setPaid(count);
      }
    }, 'No se pudieron marcar todas. Probá de nuevo: las que ya quedaron pagadas no se repiten.');
    if (ok) onDone(`Listo, marqué como pagadas las comisiones de ${pay.sellerName} por ${pay.totalLabel}.`);
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Pagar comisiones</p>
      <p className="mt-1 text-[15px] font-bold text-slate-950">
        {pay.sellerName} · {pay.totalLabel}
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {pay.items.map((item, index) => (
          <li className="flex items-center gap-3 py-2 text-[13.5px]" key={item.id}>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-semibold text-slate-800">{item.title}</span>
              <span className="block text-[12.5px] text-slate-500">
                {[item.buyerCompanyName, new Date(item.createdAt).toLocaleDateString('es-AR')].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="font-semibold text-slate-900">{item.amountLabel}</span>
            {index < paid ? <span className="text-emerald-600">✓</span> : null}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/comisiones`}>
          Ver comisiones
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Pagadas</span>
        ) : (
          <button className={primary} disabled={state === 'sending'} onClick={() => void confirm()} type="button">
            {state === 'sending' ? 'Marcando…' : 'Confirmar pago'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

/** Alta de un vendedor: le llega un link para elegir su contraseña. */
export function InviteCard({ invite, token, onDone }: { invite: SellerInviteRecord; token: string; onDone: (text: string) => void }) {
  const [form, setForm] = useState(invite);
  const { state, error, run } = useAction();
  const valid = form.firstName.trim() && form.lastName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  async function confirm() {
    const ok = await run(
      () => atarApi.createSeller({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim().toLowerCase() }, token),
      'No se pudo dar de alta. Probá de nuevo.',
    );
    if (ok) onDone(`Listo, invité a ${form.firstName.trim()}. Le llegó un mail a ${form.email.trim()} para activar su cuenta.`);
  }
  const field = (key: keyof SellerInviteRecord, label: string, type = 'text') => (
    <label className="block text-[12.5px] font-semibold text-slate-600">
      {label}
      <input
        className={`${input} mt-1`}
        disabled={state !== 'idle'}
        onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
        type={type}
        value={form[key]}
      />
    </label>
  );
  return (
    <div className={box}>
      <p className={eyebrow}>Dar de alta un vendedor</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {field('firstName', 'Nombre')}
        {field('lastName', 'Apellido')}
        <div className="sm:col-span-2">{field('email', 'Email', 'email')}</div>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/equipo`}>
          Ver equipo
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Invitación enviada</span>
        ) : (
          <button className={primary} disabled={!valid || state === 'sending'} onClick={() => void confirm()} type="button">
            {state === 'sending' ? 'Invitando…' : 'Invitar'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}

/** Vendedores independientes que pidieron representar a la empresa. */
export function RepresentationCard({ representation, token, onDone }: { representation: SellerRepresentationRecord; token: string; onDone: (text: string) => void }) {
  const [answered, setAnswered] = useState<Record<string, 'accept' | 'reject'>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function respond(id: string, name: string, action: 'accept' | 'reject') {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      await atarApi.respondRepresentation(id, action, token);
      setAnswered((current) => ({ ...current, [id]: action }));
      onDone(action === 'accept' ? `Listo, ${name} ya representa a tu empresa. Le avisé.` : `Listo, rechacé el pedido de ${name}.`);
    } catch (caught) {
      setError(message(caught, 'No se pudo responder. Probá de nuevo.'));
    } finally {
      setBusyId(null);
    }
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Pedidos de representación</p>
      <ul className="mt-2 divide-y divide-slate-100">
        {representation.items.map((item) => {
          const highlighted = item.id === representation.highlightId;
          const done = answered[item.id];
          return (
            <li className={`flex flex-wrap items-center gap-3 py-2.5 ${highlighted ? '-mx-2 rounded-xl bg-indigo-50 px-2' : ''}`} key={item.id}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">{item.sellerName}</span>
                <span className="block break-words text-[12.5px] text-slate-500">{item.email}</span>
                {item.message ? <span className="mt-0.5 block text-[13px] text-slate-700">«{item.message}»</span> : null}
              </span>
              {done ? (
                <span className="text-[13px] font-semibold text-emerald-700">{done === 'accept' ? 'Aceptado' : 'Rechazado'}</span>
              ) : (
                <span className="flex gap-2">
                  <button
                    className={`${highlighted && representation.action === 'reject' ? primary : secondary} h-9 text-[13px]`}
                    disabled={Boolean(busyId)}
                    onClick={() => void respond(item.id, item.sellerName, 'reject')}
                    type="button"
                  >
                    Rechazar
                  </button>
                  <button
                    className={`${highlighted && representation.action !== 'reject' ? primary : secondary} h-9 text-[13px]`}
                    disabled={Boolean(busyId)}
                    onClick={() => void respond(item.id, item.sellerName, 'accept')}
                    type="button"
                  >
                    Aceptar
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorText error={error} />
    </div>
  );
}

/** Precio de referencia del catálogo: se actualiza manteniendo el resto de sus datos. */
export function PriceUpdateCard({ update, token, onDone }: { update: SellerPriceUpdateRecord; token: string; onDone: (text: string) => void }) {
  const { state, error, run } = useAction();
  const { price } = update;
  const money = (value: number, currency: string) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 4 }).format(value);
  async function confirm() {
    const ok = await run(
      () =>
        atarApi.updateReferencePrice(
          price.id,
          {
            category: price.category,
            productName: price.productName,
            unitPrice: update.to,
            currency: update.currency,
            unit: price.unit,
            minQuantity: price.minQuantity,
            notes: price.notes,
          },
          token,
        ),
      'No se pudo actualizar el precio. Probá de nuevo.',
    );
    if (ok) onDone(`Listo, ${price.productName} quedó a ${money(update.to, update.currency)} por ${price.unit}.`);
  }
  return (
    <div className={box}>
      <p className={eyebrow}>Precio de referencia</p>
      <p className="mt-1 break-words text-[15px] font-bold text-slate-950">{price.productName}</p>
      <p className="mt-1 text-[14px] text-slate-700">
        <span className="text-slate-400 line-through">{money(price.unitPrice, price.currency)}</span> → <strong>{money(update.to, update.currency)}</strong> por {price.unit}
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className={secondary} href={`${BASE}/precios`}>
          Ver precios
        </Link>
        {state === 'done' ? (
          <span className={doneBadge}>Precio actualizado</span>
        ) : (
          <button className={primary} disabled={state === 'sending'} onClick={() => void confirm()} type="button">
            {state === 'sending' ? 'Actualizando…' : 'Actualizar'}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </div>
  );
}
