'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { errorText, prepareImage, useVoiceIO, type PreparedImage } from '@/components/assistant/use-voice-io';
import { useAuth } from '@/components/auth/auth-provider';
import { useRegion } from '@/components/region/region-provider';
import {
  atarApi,
  type AssistantDeliveryRecord,
  type AssistantItemRecord,
  type AssistantSupplierMatch,
  type AssistantTurnPayload,
} from '@/lib/atar-api';
import {
  categoryIconFor,
  emptyDraft,
  missingCount,
  newLine,
  saveDraft,
  visibleSpecFields,
  type ProductLine,
} from '@/lib/new-request';
import { getDefaultUnit } from '@/lib/request-units';
import { AtariaAvatar, Bubble, FlowHeader, primaryButton, secondaryButton, useCategories } from './flow-screens';

/**
 * "Pedí con tu voz o una foto": el comprador dicta su pedido, sube una foto
 * de una lista escrita o una factura, o escribe. ATARIA (Claude en la API)
 * arma la lista, pregunta lo que falta (y lo dice en voz alta) y el comprador
 * confirma para seguir en el paso a paso, donde revisa y envía. También puede
 * pedir "hablar con un vendedor de X" y se le abre el chat con esa empresa.
 */

const BASE = '/dashboard/comprador/solicitudes/nueva';

const GREETING =
  'Hola, soy ATARIA. Contame qué necesitás cotizar, con cantidades si las sabés. También podés mandarme una foto de tu lista o de una factura. Y si querés hablar con un vendedor de alguna empresa, decímelo.';

type ChatEntry = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrl?: string;
  /** Respuesta a "quiero hablar con un vendedor de X". */
  supplier?: { query: string; matches: AssistantSupplierMatch[] };
};

const EMPTY_DELIVERY: AssistantDeliveryRecord = { city: null, address: null, when: null, date: null, notes: null };

let entryCounter = 0;
function entryId() {
  entryCounter += 1;
  return `m${Date.now().toString(36)}${entryCounter}`;
}

function toProductLine(item: AssistantItemRecord): ProductLine {
  return newLine({
    name: item.name,
    category: item.category,
    quantity: item.quantity ? String(item.quantity) : '',
    unit: item.unit || getDefaultUnit(item.category),
    details: item.details,
    specs: item.specs,
  });
}

function Icon({ name, className = 'h-5 w-5' }: { name: 'mic' | 'stop' | 'camera' | 'send' | 'speaker' | 'mute' | 'chat'; className?: string }) {
  const paths = {
    mic: (
      <>
        <rect height="12" rx="3" width="6" x="9" y="2" />
        <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
      </>
    ),
    stop: <rect height="12" rx="2" width="12" x="6" y="6" />,
    camera: (
      <>
        <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
        <circle cx="12" cy="13.5" r="3.5" />
      </>
    ),
    send: <path d="M5 12h14M13 6l6 6-6 6" />,
    speaker: <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />,
    mute: <path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6" />,
    chat: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
  };
  return (
    <svg aria-hidden="true" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

export function AssistantFlow() {
  const router = useRouter();
  const { session } = useAuth();
  const { categoryName } = useRegion();
  const categories = useCategories();
  const token = session?.accessToken ?? '';

  const [entries, setEntries] = useState<ChatEntry[]>([{ id: 'hello', role: 'assistant', text: GREETING }]);
  const [items, setItems] = useState<AssistantItemRecord[]>([]);
  const [delivery, setDelivery] = useState<AssistantDeliveryRecord>(EMPTY_DELIVERY);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<'thinking' | 'opening' | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const { status, voiceOn, toggleVoice, speak, stopSpeaking, recording, transcribing, seconds, startRecording, stopRecording, canDictate } =
    useVoiceIO({ token, onError: setError, onTranscript: (heard) => sendTurn(heard) });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries, busy, transcribing]);

  async function sendTurn(userText: string, image?: PreparedImage) {
    if (!token) {
      setError('No se encontró la sesión. Volvé a iniciar sesión.');
      return;
    }
    stopSpeaking();
    setError(null);
    const userEntry: ChatEntry = { id: entryId(), role: 'user', text: userText, imageUrl: image?.previewUrl };
    const history = [...entries, userEntry];
    setEntries(history);
    setBusy('thinking');

    const payload: AssistantTurnPayload = {
      messages: history.slice(-40).map((entry) => ({ role: entry.role, text: entry.text })),
      state: { items, delivery },
      ...(image ? { image: { data: image.data, mediaType: 'image/jpeg' } } : {}),
    };

    try {
      const result = await atarApi.assistantTurn(payload, token);
      setItems(result.items);
      setDelivery(result.delivery);
      setReady(result.readyToConfirm);
      const replies: ChatEntry[] = [{ id: entryId(), role: 'assistant', text: result.reply }];
      if (result.intent === 'contact_supplier' && result.supplierQuery) {
        const matches = result.supplierMatches ?? [];
        replies.push({
          id: entryId(),
          role: 'assistant',
          text:
            matches.length === 0
              ? `No encontré ninguna empresa con vendedores en ATAR que se llame “${result.supplierQuery}”. ¿Me decís el nombre de otra forma?`
              : matches.length === 1
                ? `Encontré a ${matches[0].name}. Tocá el botón y te abro el chat.`
                : `Encontré ${matches.length} empresas parecidas. Elegí con cuál querés hablar.`,
          supplier: { query: result.supplierQuery, matches },
        });
      }
      setEntries((current) => [...current, ...replies]);
      void speak(replies.map((reply) => reply.text).join(' '));
    } catch (caught) {
      setError(errorText(caught, 'No pude procesar el pedido. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  function sendText() {
    const value = text.trim();
    if (!value || busy) return;
    setText('');
    void sendTurn(value);
  }

  async function handlePhoto(file: File | undefined) {
    if (!file || busy) return;
    if (!file.type.startsWith('image/')) {
      setError('Subí una foto (JPG o PNG).');
      return;
    }
    try {
      const image = await prepareImage(file);
      await sendTurn('Te mando una foto con mi pedido.', image);
    } catch {
      setError('No pude abrir esa foto. Probá con otra o sacala de nuevo.');
    }
  }

  async function openChat(match: AssistantSupplierMatch) {
    if (!token || busy) return;
    setBusy('opening');
    setError(null);
    try {
      const conversation = await atarApi.getOrCreateSupplierInquiry(match.id, token);
      router.push(`/dashboard/comprador/mensajes?c=${conversation.id}`);
    } catch (caught) {
      setBusy(null);
      setError(errorText(caught, 'No pude abrir el chat. Probá de nuevo.'));
    }
  }

  function confirmOrder() {
    if (items.length === 0) return;
    stopSpeaking();
    const contactName = [session?.user.firstName, session?.user.lastName].filter(Boolean).join(' ');
    saveDraft({
      ...emptyDraft(),
      step: 2,
      products: items.map(toProductLine),
      contactName,
      city: delivery.city ?? '',
      address: delivery.address ?? '',
      notes: delivery.notes ?? '',
      when: delivery.when ?? 'asap',
      date: delivery.when === 'date' ? (delivery.date ?? '') : '',
    });
    router.push(`${BASE}?modo=seguir`);
  }

  const lines = items.map(toProductLine);
  const missingByLine = lines.map((line) => missingCount(line, visibleSpecFields(categories, line)));
  const totalMissing = missingByLine.reduce((total, value) => total + value, 0);
  const disabled = Boolean(busy) || transcribing || status?.assistant === false;

  return (
    <div className="mx-auto w-full max-w-[1180px] pb-28 pt-2 lg:pb-10">
      <FlowHeader
        crumb="Con tu voz o una foto"
        text="Dictale tu pedido a ATARIA o mandale una foto de tu lista o factura. Te pregunta lo que falte y vos confirmás."
        title="Pedí con tu voz o una foto"
      />

      {status?.assistant === false ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] text-amber-800">
          El asistente no está disponible en este momento. Podés armar tu solicitud desde el catálogo.
        </p>
      ) : null}

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="flex min-h-[420px] flex-col rounded-2xl border border-slate-300 bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
            <span className="flex items-center gap-2 text-[13.5px] font-semibold text-slate-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              ATARIA
            </span>
            {status?.voice ? (
              <button
                aria-pressed={voiceOn}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-100"
                onClick={toggleVoice}
                type="button"
              >
                <Icon className="h-4 w-4" name={voiceOn ? 'speaker' : 'mute'} />
                {voiceOn ? 'Voz activada' : 'Voz apagada'}
              </button>
            ) : null}
          </div>

          <div aria-live="polite" className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 lg:max-h-[60vh]">
            {entries.map((entry) =>
              entry.role === 'user' ? (
                <Bubble key={entry.id} from="me">
                  {entry.imageUrl ? (
                    // Vista previa local (blob:), no pasa por el optimizador de imágenes.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt="Foto enviada" className="mb-2 max-h-52 rounded-lg object-contain" src={entry.imageUrl} />
                  ) : null}
                  {entry.text}
                </Bubble>
              ) : entry.supplier && entry.supplier.matches.length > 0 ? (
                <div key={entry.id} className="flex items-start gap-2.5">
                  <AtariaAvatar />
                  <div className="min-w-0 flex-1 space-y-2.5 rounded-2xl rounded-tl-md bg-[#f1f4ff] p-3.5 text-[14.5px] text-slate-800">
                    <p>{entry.text}</p>
                    <ul className="space-y-2">
                      {entry.supplier.matches.map((match) => (
                        <li key={match.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-semibold text-slate-900">{match.name}</span>
                            <span className="block truncate text-[12px] text-slate-500">
                              {[match.city, match.sellers.length ? `Vendedores: ${match.sellers.slice(0, 3).join(', ')}` : null].filter(Boolean).join(' · ') ||
                                'Proveedor en ATAR'}
                            </span>
                          </span>
                          <button className={`${primaryButton} h-9 px-3.5 text-[13px]`} disabled={Boolean(busy)} onClick={() => void openChat(match)} type="button">
                            <Icon className="h-4 w-4" name="chat" />
                            Abrir chat
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <Bubble key={entry.id} from="ataria">
                  {entry.text}
                </Bubble>
              ),
            )}
            {transcribing || busy === 'thinking' ? (
              <div className="flex items-center gap-2.5 text-[13.5px] text-slate-500">
                <AtariaAvatar />
                <span className="inline-flex items-center gap-1">
                  {transcribing ? 'Escuchando tu audio' : 'Armando tu pedido'}
                  <span className="animate-pulse">…</span>
                </span>
              </div>
            ) : null}
            <div ref={endRef} />
          </div>

          {error ? <p className="mx-4 mb-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13.5px] text-rose-700">{error}</p> : null}

          <div className="border-t border-slate-200 p-3">
            {recording ? (
              <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-2 pl-4">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                <span className="flex-1 text-[14px] font-semibold text-rose-700">
                  Grabando… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                </span>
                <button className="h-10 rounded-xl px-3 text-[13.5px] font-semibold text-slate-600 hover:bg-white" onClick={() => stopRecording(true)} type="button">
                  Cancelar
                </button>
                <button className={`${primaryButton} bg-rose-600 hover:bg-rose-700`} onClick={() => stopRecording()} type="button">
                  <Icon className="h-4 w-4" name="stop" />
                  Enviar audio
                </button>
              </div>
            ) : (
              <div className="flex items-end gap-2">
                {canDictate ? (
                  <button
                    aria-label="Dictar el pedido"
                    className={`${primaryButton} h-12 w-12 shrink-0 rounded-2xl px-0`}
                    disabled={disabled}
                    onClick={() => void startRecording()}
                    title="Dictar el pedido"
                    type="button"
                  >
                    <Icon className="h-6 w-6" name="mic" />
                  </button>
                ) : null}
                <button
                  aria-label="Subir una foto de la lista o factura"
                  className={`${secondaryButton} h-12 w-12 shrink-0 rounded-2xl px-0`}
                  disabled={disabled}
                  onClick={() => fileRef.current?.click()}
                  title="Subir una foto"
                  type="button"
                >
                  <Icon className="h-6 w-6" name="camera" />
                </button>
                <input
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    void handlePhoto(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                  ref={fileRef}
                  type="file"
                />
                <div className="flex min-w-0 flex-1 items-end gap-2 rounded-2xl border border-[var(--field-border)] p-1.5 focus-within:border-[#1f5bff] focus-within:ring-4 focus-within:ring-[#1f5bff]/10">
                  <textarea
                    className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[14.5px] outline-none placeholder:text-slate-400"
                    disabled={status?.assistant === false}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        sendText();
                      }
                    }}
                    placeholder={canDictate ? 'O escribilo acá…' : 'Escribí tu pedido…'}
                    rows={1}
                    value={text}
                  />
                  <button aria-label="Enviar" className={`${primaryButton} h-9 w-9 px-0`} disabled={!text.trim() || disabled} onClick={sendText} type="button">
                    <Icon className="h-4 w-4" name="send" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="rounded-2xl border border-slate-300 bg-white p-4 lg:sticky lg:top-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-slate-950">Tu pedido</h2>
            {lines.length > 0 ? (
              <span className="text-[12.5px] font-semibold text-slate-500">
                {lines.length} producto{lines.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>

          {lines.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-6 text-center text-[13.5px] text-slate-500">
              Acá vas a ver los productos a medida que se los contás a ATARIA.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
              {lines.map((line, index) => {
                const specs = Object.entries(line.specs)
                  .map(([, value]) => value)
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li key={line.id} className="flex items-start gap-3 px-3.5 py-2.5">
                    <Image alt="" className="mt-0.5 h-9 w-9 shrink-0 object-contain" height={36} src={categoryIconFor(line.category)} width={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-slate-900">{line.name}</span>
                      <span className="block text-[12px] text-slate-500">
                        {Number(line.quantity) > 0 ? `${Number(line.quantity).toLocaleString('es-AR')} ${line.unit}` : 'Falta la cantidad'}
                        {line.category ? ` · ${categoryName(line.category)}` : ''}
                      </span>
                      {specs ? <span className="mt-0.5 block text-[12px] text-slate-600">{specs}</span> : null}
                      {missingByLine[index] > 0 ? (
                        <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-700">
                          Falta{missingByLine[index] === 1 ? '' : 'n'} {missingByLine[index]} dato{missingByLine[index] === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {delivery.city || delivery.address || delivery.when ? (
            <p className="mt-3 text-[13px] text-slate-600">
              <b className="text-slate-800">Entrega:</b>{' '}
              {[delivery.address, delivery.city].filter(Boolean).join(', ')}
              {delivery.when
                ? `${delivery.city || delivery.address ? ' · ' : ''}${
                    delivery.when === 'asap' ? 'lo antes posible' : delivery.when === 'date' ? `para el ${delivery.date}` : `en ${delivery.when} días`
                  }`
                : ''}
            </p>
          ) : null}

          {lines.length > 0 ? (
            <div className="mt-4 space-y-2">
              <button className={`${primaryButton} w-full`} disabled={Boolean(busy)} onClick={confirmOrder} type="button">
                {ready || totalMissing === 0 ? 'Confirmar pedido' : 'Confirmar y completar a mano'}
              </button>
              <p className="text-center text-[12px] text-slate-500">
                Después revisás la entrega y a quién se la mandás. Nada se envía sin tu confirmación final.
              </p>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
