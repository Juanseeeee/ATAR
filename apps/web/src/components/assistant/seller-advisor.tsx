'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ApiError,
  atarApi,
  type ConversationRecord,
  type HomeBriefingRecord,
  type InProcessOrderRecord,
  type QuoteRecord,
  type ReferencePriceRecord,
  type RepresentationRequestRecord,
  type RequestRecord,
  type TeamMemberRecord,
  type SellerAdvisorCardRecord,
  type SellerAdvisorTurnRecord,
  type SellerCommissionsResponse,
  type SellerDailySummaryRecord,
  type SellerOrderUpdateRecord,
  type SellerQuoteDraftRecord,
} from '@/lib/atar-api';
import { buildSellerContext, buildSellerSummary, mockSellerTurn, sellerTurnFromAi, summarySpeech, type SellerData } from '@/lib/seller-advisor-mock';
import { SUPPLIER_COUNTERS_REFRESH_EVENT } from '@/lib/dashboard-hooks';
import { parsePriceInput, priceToInput, saveQuoteHandoff, type AtariaQuoteHandoff } from '@/lib/ataria-quote-handoff';
import { useWorkspace } from '@/components/auth/workspace-provider';
import { AtariaShowcase, AtarBrand, ExampleCards, FitToHeight, HomeWaves, ProfileTalkCard, ProfileWriteCard, type ExampleItem, type ShowcaseItem } from './advisor-home';
import { briefingItems, briefingSpeech, pickHomeItems } from './home-briefing';
import AtariaCharacter, { type AtariaMood, type AtariaTone } from './ataria-character';
import { useVoiceIO } from './use-voice-io';
import { AssignCard, DocumentCard, FollowUpCard, InviteCard, NoteCard, PayCommissionsCard, PriceUpdateCard, RepresentationCard } from './seller-action-cards';

/**
 * Inicio del vendedor y del proveedor: ATARIA como asistente de ventas.
 *
 * Mismo diseño que el inicio del comprador, con los colores del panel de
 * ventas (la escala `indigo` se corre al verde del vendedor o al violeta de la
 * empresa dentro de `.theme-supplier`).
 *
 * - En el primer ingreso del día ATARIA saluda con el resumen: solicitudes
 *   nuevas, mensajes sin leer, cotizaciones para seguir y pedidos para
 *   actualizar, y lo dice en voz alta si la voz está activada.
 * - Claude interpreta cada mensaje (/assistant/seller/interpret) sobre los
 *   datos del vendedor y las tarjetas se arman con esos datos reales
 *   (lib/seller-advisor-mock). Si la IA no está disponible, responde el
 *   reconocimiento por palabras clave. Ver docs/ataria-ventas.md.
 * - Las cotizaciones y las respuestas a clientes se mandan desde la tarjeta,
 *   con un toque, después de revisarlas.
 */

const BASE = '/dashboard/proveedor';
const SELLER_EXAMPLES: ExampleItem[] = [
  { label: '¿Qué solicitudes nuevas tengo?', text: '¿Qué solicitudes nuevas tengo?', icon: 'file' },
  { label: 'Respondé mis mensajes sin leer', text: 'Mensajes sin leer', icon: 'chat' },
  { label: 'Armá una cotización', text: 'Armá una cotización', icon: 'tag' },
];
const SUMMARY_DAY_KEY = 'atar:seller:summary-day';

type Entry =
  | { id: string; kind: 'text'; role: 'user' | 'assistant'; text: string }
  | { id: string; kind: 'card'; card: SellerAdvisorCardRecord }
  | { id: string; kind: 'suggestions'; items: string[] }
  | { id: string; kind: 'in_process'; orders: InProcessOrderRecord[] };

const NARROW_QUERY = '(max-width: 639px)';
/** Pantalla de celular (para textos más cortos donde no entran). */
function useNarrowScreen() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(NARROW_QUERY);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

let counter = 0;
const newId = () => `s${Date.now().toString(36)}${(counter += 1)}`;

function today() {
  return new Date().toISOString().slice(0, 10);
}

function Icon({ name, className = 'h-5 w-5' }: { name: 'mic' | 'stop' | 'send' | 'speaker' | 'mute' | 'plus' | 'clip' | 'chat' | 'file' | 'tag' | 'box' | 'users' | 'pencil' | 'arrow' | 'copy'; className?: string }) {
  const paths = {
    mic: (
      <>
        <rect height="12" rx="3" width="6" x="9" y="2" />
        <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
      </>
    ),
    stop: <rect height="12" rx="2" width="12" x="6" y="6" />,
    send: <path d="M5 12h14M13 6l6 6-6 6" />,
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
    speaker: <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />,
    mute: <path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    clip: <path d="m21 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a2 2 0 0 1-2.8-2.8l7.9-7.9" />,
    chat: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
    file: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
    tag: (
      <>
        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
        <path d="M7.5 7.5h.01" />
      </>
    ),
    box: (
      <>
        <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
        <path d="M3 8l9 5 9-5M12 13v8" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" />
      </>
    ),
    pencil: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
    copy: (
      <>
        <rect height="12" rx="2" width="12" x="8" y="8" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

export default function SellerAdvisor({
  token,
  userId,
  firstName,
  openRequests,
  myQuotes,
  atariaPrompt = '',
}: {
  token: string;
  userId: string;
  firstName: string;
  openRequests: RequestRecord[];
  myQuotes: QuoteRecord[];
  /** Llegó desde un aviso ("Resolver con ATARIA"): se lo pide al abrir. */
  atariaPrompt?: string;
}) {
  const router = useRouter();
  // Verde para el vendedor, violeta para la empresa (como el resto del panel).
  const { isSeller, isManager } = useWorkspace();
  const tone: AtariaTone = isSeller ? 'green' : 'violet';
  const narrow = useNarrowScreen();
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [commissions, setCommissions] = useState<SellerCommissionsResponse | null>(null);
  const [summary, setSummary] = useState<SellerDailySummaryRecord | null>(null);
  const [firstToday, setFirstToday] = useState(false);
  // Pendientes de pedidos, entregas, facturas y (al dueño) vendedores.
  const [briefing, setBriefing] = useState<HomeBriefingRecord | null>(null);
  const [briefingLoaded, setBriefingLoaded] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceTurn, setVoiceTurn] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Si el servidor todavía no tiene la ATARIA de ventas, se usa el simulador.
  const mockRef = useRef(false);
  const entriesRef = useRef<Entry[]>([]);
  const greetedRef = useRef(false);

  // Solicitudes cotizadas desde ATARIA en esta sesión (hasta que se recarguen los datos).
  const [sentRequestIds, setSentRequestIds] = useState<string[]>([]);
  // Para las acciones del dueño (asignar, alta de vendedores, representación) y los precios.
  const [team, setTeam] = useState<TeamMemberRecord[] | null>(null);
  const [prices, setPrices] = useState<ReferencePriceRecord[] | null>(null);
  const [representation, setRepresentation] = useState<RepresentationRequestRecord[] | null>(null);
  const data: SellerData = { openRequests, myQuotes, conversations, commissions, sentRequestIds, isManager, team, prices, representation };
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = { openRequests, myQuotes, conversations, commissions, sentRequestIds, isManager, team, prices, representation };
    entriesRef.current = entries;
  });

  // Listos los datos extra: recién ahí se resuelve un pedido que vino de un aviso.
  const [extrasReady, setExtrasReady] = useState(false);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const loads: Promise<unknown>[] = [
      atarApi.listReferencePrices(token).then((value) => {
        if (!cancelled) setPrices(value);
      }),
    ];
    if (isManager) {
      loads.push(
        atarApi.getSupplierTeam(token).then((value) => {
          if (!cancelled) setTeam(value);
        }),
        atarApi.getCompanyRepresentation(token).then((value) => {
          if (!cancelled) setRepresentation(value.incoming.filter((item) => item.status === 'PENDING'));
        }),
      );
    }
    void Promise.allSettled(loads).then(() => {
      if (!cancelled) setExtrasReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [token, isManager]);

  // Chats del vendedor (mensajes sin leer y respuestas sugeridas).
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getConversations(undefined, token)
      .then((value) => {
        if (!cancelled) setConversations(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Comisiones de vendedores ("¿cuánto le debo a…?"). El dueño ve las de
  // todo el equipo; el vendedor, las suyas.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getSellerCommissions(token)
      .then((value) => {
        if (!cancelled) setCommissions(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Resumen del día: del servidor o, si todavía no existe, armado acá.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .sellerAdvisorSummary(token)
      .then((value) => {
        if (!cancelled) setSummary(value);
      })
      .catch(() => {
        if (!cancelled) setSummary(buildSellerSummary(dataRef.current));
      });
    return () => {
      cancelled = true;
    };
  }, [token, openRequests, myQuotes, conversations]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getHomeBriefing('supplier', token)
      .then((value) => {
        if (!cancelled) setBriefing(value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setBriefingLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // ¿Es el primer ingreso del día? (se lee después de montar).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const key = `${SUMMARY_DAY_KEY}:${userId}`;
        if (window.localStorage.getItem(key) !== today()) {
          window.localStorage.setItem(key, today());
          setFirstToday(true);
        }
      } catch {
        // Sin almacenamiento: el resumen se muestra igual, sin el saludo.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [userId]);

  const append = useCallback((...next: Entry[]) => setEntries((current) => [...current, ...next]), []);

  const handledPromptRef = useRef('');
  useEffect(() => {
    if (!token || !extrasReady || !atariaPrompt || handledPromptRef.current === atariaPrompt) return;
    handledPromptRef.current = atariaPrompt;
    router.replace('/dashboard/proveedor', { scroll: false });
    const timer = window.setTimeout(() => void sendTurn(atariaPrompt), 0);
    return () => window.clearTimeout(timer);
    // sendTurn usa refs: no hace falta como dependencia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, extrasReady, atariaPrompt, router]);

  const voice = useVoiceIO({
    token,
    onError: (message) => {
      setError(message);
      if (message) setVoiceTurn(false);
    },
    onTranscript: (heard) => {
      setVoiceTurn(true);
      return sendTurn(heard);
    },
  });

  // Primer ingreso del día: ATARIA dice el resumen en voz alta (una vez).
  const speak = voice.speak;
  useEffect(() => {
    if (!firstToday || !summary || !briefingLoaded || greetedRef.current || !voice.status?.voice) return;
    greetedRef.current = true;
    const extra = briefingSpeech(briefing);
    void speak(extra ? `${summarySpeech(firstName, summary)} Además, ${extra}.` : summarySpeech(firstName, summary));
  }, [firstToday, summary, briefing, briefingLoaded, voice.status?.voice, speak, firstName]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length, busy]);

  function showTurn(result: SellerAdvisorTurnRecord) {
    append(
      { id: newId(), kind: 'text', role: 'assistant', text: result.reply },
      ...result.cards.map((card) => ({ id: newId(), kind: 'card' as const, card })),
      ...(result.suggestions?.length ? [{ id: newId(), kind: 'suggestions' as const, items: result.suggestions }] : []),
    );
    void voice.speak(result.reply);
  }

  async function sendTurn(userText: string) {
    const trimmed = userText.trim();
    if (!trimmed || busy) return;
    voice.stopSpeaking();
    setError(null);
    const history = [...entriesRef.current, { id: newId(), kind: 'text' as const, role: 'user' as const, text: trimmed }];
    setEntries(history);
    setBusy(true);
    try {
      let result: SellerAdvisorTurnRecord;
      if (mockRef.current) {
        // Una pausa corta, como si pensara: así se ve el estado "pensando".
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        result = mockSellerTurn(trimmed, dataRef.current, firstName);
      } else {
        try {
          const { context, refs } = buildSellerContext(dataRef.current);
          const ai = await atarApi.sellerAdvisorInterpret(
            {
              messages: history
                .filter((entry): entry is Extract<Entry, { kind: 'text' }> => entry.kind === 'text')
                .slice(-40)
                .map((entry) => ({ role: entry.role, text: entry.text })),
              context,
              // Para preguntas puntuales el servidor lee la solicitud o la cotización (con sus permisos).
              refIds: { ...refs.requests, ...refs.quotes },
            },
            token,
          );
          result = sellerTurnFromAi(ai, dataRef.current, firstName, refs);
        } catch (caught) {
          // Sin IA (servidor viejo o sin ANTHROPIC_API_KEY): palabras clave.
          if (!(caught instanceof ApiError) || (caught.status !== 404 && caught.status !== 503)) throw caught;
          mockRef.current = true;
          await new Promise((resolve) => window.setTimeout(resolve, 700));
          result = mockSellerTurn(trimmed, dataRef.current, firstName);
        }
      }
      showTurn(result);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : 'No pude responder. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  /** Cotización mandada desde la tarjeta: ATARIA lo confirma y la saca de pendientes. */
  function quoteSent(requestId: string, buyerName: string, updated = false) {
    setSentRequestIds((current) => (current.includes(requestId) ? current : [...current, requestId]));
    window.dispatchEvent(new Event(SUPPLIER_COUNTERS_REFRESH_EVENT));
    if (updated) {
      const done = `Listo, actualicé la cotización de ${buyerName}. Le llega el aviso con los cambios.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: done });
      void voice.speak(done);
      return;
    }
    const left = dataRef.current.openRequests.filter(
      (request) => request.id !== requestId && !dataRef.current.myQuotes.some((quote) => quote.requestId === request.id) && !(dataRef.current.sentRequestIds ?? []).includes(request.id),
    ).length;
    const reply = `Listo, le mandé la cotización a ${buyerName}. Te aviso cuando responda.${left ? ` Te ${left === 1 ? 'queda 1 solicitud' : `quedan ${left} solicitudes`} sin cotizar.` : ' Ya no te quedan solicitudes sin cotizar.'}`;
    append({ id: newId(), kind: 'text', role: 'assistant', text: reply }, ...(left ? [{ id: newId(), kind: 'suggestions' as const, items: ['¿Qué solicitudes tengo sin cotizar?'] }] : []));
    void voice.speak(reply);
  }

  /** Acción confirmada en una tarjeta: ATARIA lo dice. */
  function say(reply: string) {
    window.dispatchEvent(new Event(SUPPLIER_COUNTERS_REFRESH_EVENT));
    append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
    void voice.speak(reply);
  }

  /** Pedido avanzado desde la tarjeta: ATARIA lo confirma (al cliente le llega el aviso). */
  function orderUpdated(buyerName: string, label: string) {
    window.dispatchEvent(new Event(SUPPLIER_COUNTERS_REFRESH_EVENT));
    const reply = `Listo, el pedido de ${buyerName} quedó ${label}. Ya le avisé al cliente.`;
    append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
    void voice.speak(reply);
  }

  function sendText(value = text) {
    if (!value.trim() || busy) return;
    setVoiceTurn(false);
    setText('');
    void sendTurn(value);
  }

  /** Botón "Pedidos en proceso": la lista de los que necesitan atención, cada uno con su botón. */
  function showInProcess() {
    voice.stopSpeaking();
    const orders = briefing?.inProcess ?? [];
    const toDispatch = orders.filter((order) => order.reason === 'dispatch').length;
    const toReceive = orders.length - toDispatch;
    const parts = [
      toDispatch ? `${toDispatch === 1 ? '1 orden confirmada' : `${toDispatch} órdenes confirmadas`} sin avanzar con la entrega` : null,
      toReceive ? `${toReceive === 1 ? '1 remito enviado' : `${toReceive} remitos enviados`} sin la confirmación del cliente` : null,
    ].filter(Boolean);
    const reply = orders.length
      ? `Tenés ${parts.join(' y ')}. Tocá un pedido para resolverlo.`
      : 'No tenés pedidos en proceso que necesiten atención. Está todo al día.';
    append({ id: newId(), kind: 'text', role: 'assistant', text: reply }, ...(orders.length ? [{ id: newId(), kind: 'in_process' as const, orders }] : []));
    void voice.speak(reply);
  }

  function reset() {
    voice.stopSpeaking();
    setEntries([]);
    setError(null);
  }

  const started = entries.length > 0;
  const working = busy || voice.transcribing;
  const voiceStage = voice.recording || voice.transcribing || voice.speaking || voice.preparingSpeech || (voiceTurn && busy);
  const lastReply = [...entries].reverse().find((entry): entry is Extract<Entry, { kind: 'text' }> => entry.kind === 'text' && entry.role === 'assistant')?.text ?? '';
  const mood: AtariaMood = voice.recording
    ? 'listening'
    : voice.speaking
      ? 'speaking'
      : working || voice.preparingSpeech
        ? 'thinking'
        : error
          ? 'error'
          : 'idle';
  const lastSuggestionsId = [...entries].reverse().find((entry) => entry.kind === 'suggestions')?.id;

  return (
    <div className={`relative isolate h-full ${started ? 'overflow-y-auto' : 'overflow-hidden'} bg-[radial-gradient(1000px_520px_at_50%_-80px,#ffffff_0%,rgba(255,255,255,0)_72%),linear-gradient(180deg,var(--brand-wash-from)_0%,var(--brand-wash-to)_100%)]`}>
      {!started ? <HomeWaves tone={tone} /> : null}
      <div className={`relative mx-auto flex w-full max-w-[1180px] flex-col px-4 pt-4 lg:px-6 ${started ? 'min-h-full' : 'h-full'}`}>
        {/* Encabezado */}
        <div className={`flex items-center gap-3 ${started ? `sticky top-0 z-30 -mx-4 -mt-4 justify-between border-b border-slate-200/70 bg-[var(--brand-wash-from)]/95 px-4 py-2.5 backdrop-blur-md lg:-mx-6 lg:px-6` : 'absolute right-4 top-3 z-10 justify-end lg:right-6'}`}>
          {started ? (
            <span className="flex items-center gap-2.5 text-[15px] font-semibold text-slate-800">
              <AtariaCharacter className="w-11" getLevel={voice.getLevel} mood={mood} tone={tone} />
              <span className="hidden sm:inline">ATARIA · tu asistente de ventas</span>
              <span className="sm:hidden">ATARIA</span>
            </span>
          ) : null}
          <span className="flex items-center gap-1">
            {voice.status?.voice ? (
              <button
                aria-pressed={voice.voiceOn}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-medium text-slate-600 hover:bg-white/80"
                onClick={voice.toggleVoice}
                type="button"
              >
                <Icon className="h-4 w-4" name={voice.voiceOn ? 'speaker' : 'mute'} />
                <span className="hidden sm:inline">{voice.voiceOn ? 'Voz activada' : 'Voz apagada'}</span>
              </button>
            ) : null}
            {started ? (
              <button className="inline-flex h-9 items-center gap-1.5 rounded-lg border-2 border-indigo-300 bg-white px-2.5 text-[14px] font-semibold text-indigo-700 hover:border-indigo-500" onClick={showInProcess} type="button">
                <Icon className="h-4 w-4" name="box" />
                <span className="hidden sm:inline">Pedidos en proceso</span>
                <span className="sm:hidden">Pedidos</span>
                {briefing?.inProcess?.length ? <span className="rounded-full bg-amber-100 px-1.5 text-[12px] font-bold text-amber-800">{briefing.inProcess.length}</span> : null}
              </button>
            ) : null}
            {started ? (
              <button className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-medium text-slate-600 hover:bg-white/80" onClick={reset} type="button">
                <Icon className="h-4 w-4" name="plus" />
                <span className="hidden sm:inline">Nueva conversación</span>
                <span className="sm:hidden">Nueva</span>
              </button>
            ) : null}
          </span>
        </div>

        <div aria-live="polite" className={started ? 'flex-1 py-6' : 'min-h-0 flex-1 py-2'}>
          {!started ? (
            <FitToHeight>
            <div className="mx-auto flex max-w-[1080px] flex-col items-center text-center">
              <AtarBrand tone={tone} />
              <h1 className="mt-2.5 text-[28px] font-extrabold leading-[1.08] tracking-[-0.035em] text-slate-950 sm:mt-5 sm:text-[44px] sm:[@media(max-height:960px)]:mt-3 sm:[@media(max-height:960px)]:text-[38px]">
                {firstName ? `${firstName}, ¿qué necesitás ` : '¿Qué necesitás '}
                <span className="text-indigo-600">hacer?</span>
              </h1>
              <p className="mt-2 max-w-[920px] text-[14.5px] leading-relaxed text-slate-600 sm:text-[16px]">
                Contale a ATARIA qué necesitás y te ayuda a responder solicitudes, armar cotizaciones y seguir a tus clientes.
              </p>

              <div className="mt-5 flex w-full justify-center sm:mt-7 [@media(max-height:960px)]:mt-4">
                <AtariaShowcase
                  badge={summary ? (firstToday ? 'Tu resumen del día' : 'Resumen de hoy') : 'Qué hace por vos'}
                  getLevel={voice.getLevel}
                  items={
                    summary || briefing
                      ? pickHomeItems([
                          ...(summary
                            ? ([
                                { value: summary.newRequests, text: summary.newRequests === 1 ? 'solicitud nueva para cotizar' : 'solicitudes nuevas para cotizar', short: 'Para cotizar', tone: 'alert', onClick: () => sendText('¿Qué solicitudes nuevas tengo?') },
                                { value: summary.unreadMessages, text: summary.unreadMessages === 1 ? 'mensaje sin leer' : 'mensajes sin leer', short: 'Mensajes', tone: 'alert', onClick: () => sendText('Mensajes sin leer') },
                                { value: summary.quotesToFollow, text: summary.quotesToFollow === 1 ? 'cotización esperando respuesta' : 'cotizaciones esperando respuesta', short: 'Cotizaciones', tone: 'info', onClick: () => sendText('Cotizaciones para seguir') },
                              ] satisfies ShowcaseItem[])
                            : []),
                          ...briefingItems(briefing, sendText),
                        ])
                      : [
                          { text: 'Te muestra las solicitudes nuevas' },
                          { text: 'Te sugiere respuestas para tus clientes' },
                          { text: 'Te arma borradores de cotización' },
                          { text: 'Te avisa qué pedidos actualizar' },
                        ]
                  }
                  mood={mood}
                  subtitle="Tu asistente inteligente de ventas industriales"
                  tone={tone}
                  tour="sales-summary"
                />
              </div>

              <InProcessButton count={briefing?.inProcess?.length ?? null} onClick={showInProcess} />

              <div className="mt-4 grid w-full max-w-[1065px] gap-3 sm:mt-5 sm:grid-cols-2 sm:gap-4 [@media(max-height:960px)]:mt-3" data-tour="advisor-start">
                <ProfileTalkCard
                  disabled={!voice.canDictate || working}
                  icon={<Icon className="h-7 w-7 sm:h-9 sm:w-9" name="mic" />}
                  onClick={() => void voice.startRecording()}
                  text="Decile qué necesitás, como en un audio"
                  title="Hablar con ATARIA"
                  tone={tone}
                />
                <ProfileWriteCard
                  icon={<Icon className="h-7 w-7 sm:h-9 sm:w-9" name="pencil" />}
                  onClick={() => inputRef.current?.focus()}
                  text="Una cotización, un mensaje o un pedido"
                  title="Escribir lo que necesito"
                  tone={tone}
                />
              </div>

              <div className="mt-6 flex w-full justify-center [@media(max-height:960px)]:mt-4 [@media(max-height:760px)]:hidden">
                <ExampleCards disabled={working} examples={SELLER_EXAMPLES} onPick={(value) => sendText(value)} tone={tone} />
              </div>
              <Link className="mt-4 hidden text-[14px] font-semibold text-slate-500 hover:text-indigo-700 sm:inline [@media(max-height:760px)]:hidden" href={`${BASE}/panel`}>
                Ver el panel completo →
              </Link>
            </div>
            </FitToHeight>
          ) : (
            <div className="mx-auto w-full max-w-[860px] space-y-4">
              {entries.map((entry) =>
                entry.kind === 'text' ? (
                  <Bubble from={entry.role} key={entry.id} text={entry.text} />
                ) : entry.kind === 'in_process' ? (
                  <div className="pl-0 sm:pl-[52px]" key={entry.id}>
                    <InProcessList orders={entry.orders} />
                  </div>
                ) : entry.kind === 'suggestions' ? (
                  entry.id === lastSuggestionsId && !busy ? (
                    <div className="flex flex-wrap gap-2 pl-0 sm:pl-[52px]" key={entry.id}>
                      {entry.items.map((item) => (
                        <button
                          className="inline-flex items-center gap-2 rounded-xl border-2 border-indigo-300 bg-white px-4 py-2.5 text-[14.5px] font-semibold text-indigo-700 shadow-[0_6px_14px_-10px_rgba(15,23,42,0.45)] transition hover:-translate-y-0.5 hover:border-indigo-500 hover:bg-indigo-50"
                          key={item}
                          onClick={() => sendText(item)}
                          type="button"
                        >
                          {item}
                          <span aria-hidden="true">→</span>
                        </button>
                      ))}
                    </div>
                  ) : null
                ) : (
                  <div className="pl-0 sm:pl-[52px]" key={entry.id}>
                    <CardView card={entry.card} firstName={firstName} onAsk={sendText} onDone={say} onOrderUpdated={orderUpdated} onQuoteSent={quoteSent} token={token} />
                  </div>
                ),
              )}
              {busy && !voiceStage ? (
                <div className="flex items-center gap-2.5 text-[13.5px] text-slate-500">
                  <AtariaCharacter className="w-14" mood="thinking" tone={tone} />
                  <span>
                    Pensando<span className="animate-pulse">…</span>
                  </span>
                </div>
              ) : null}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Barra para hablar o escribir */}
        <div className={`sticky bottom-0 z-20 -mx-4 px-4 pb-3 pt-4 lg:-mx-6 lg:px-6 lg:pb-5 ${started ? 'bg-gradient-to-t from-[var(--brand-wash-to)] via-[var(--brand-wash-to)]/85 to-transparent' : ''}`}>
          <div className="mx-auto w-full max-w-[1150px]">
            {error ? <p className="mb-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13.5px] text-rose-700">{error}</p> : null}
            {voiceStage ? (
              <VoiceStage
                tone={tone}
                getLevel={voice.getLevel}
                lastReply={lastReply}
                mood={mood}
                onCancel={() => voice.stopRecording(true)}
                onDone={() => voice.stopRecording()}
                onSilence={() => {
                  voice.stopSpeaking();
                  setVoiceTurn(false);
                }}
                seconds={voice.seconds}
                showCharacter={started}
                transcribing={voice.transcribing}
              />
            ) : (
              <div className="flex items-end gap-2 rounded-[20px] border border-slate-200 bg-white p-2 pl-3 shadow-[0_14px_40px_-18px_rgba(15,23,42,0.35)] focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-500/10">
                <span className="hidden h-12 w-8 shrink-0 items-center justify-center text-slate-400 sm:flex">
                  <Icon name="chat" />
                </span>
                <textarea
                  className="max-h-36 min-h-[48px] flex-1 resize-none bg-transparent px-1 py-3 text-[16px] outline-none placeholder:text-slate-400 composer-field"
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      sendText();
                    }
                  }}
                  placeholder={started ? 'Escribile a ATARIA…' : narrow ? '¿Qué necesitás?' : '¿Qué necesitás? Contale a ATARIA…'}
                  ref={inputRef}
                  rows={1}
                  value={text}
                />
                {voice.canDictate ? (
                  <button
                    aria-label="Hablar con ATARIA"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-slate-200 bg-indigo-50 text-indigo-700 transition hover:border-indigo-300 disabled:opacity-50"
                    disabled={working}
                    onClick={() => void voice.startRecording()}
                    type="button"
                  >
                    <Icon className="h-6 w-6" name="mic" />
                  </button>
                ) : null}
                <button
                  aria-label="Enviar"
                  className="flex h-12 w-[60px] shrink-0 items-center justify-center rounded-[14px] bg-indigo-600 text-white shadow-[0_8px_20px_-6px_rgb(var(--accent-rgb)/0.6)] transition hover:bg-indigo-700 disabled:cursor-not-allowed"
                  disabled={working || !text.trim()}
                  onClick={() => sendText()}
                  type="button"
                >
                  <svg aria-hidden="true" className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Bubble({ from, text }: { from: 'user' | 'assistant'; text: string }) {
  if (from === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-tr-md bg-indigo-600 px-4 py-2.5 text-[14.5px] leading-relaxed text-white">{text}</div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="ATARIA" className="h-10 w-10 shrink-0 object-contain" src="/botatar.png?v=3" />
      <div className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-tl-md bg-white px-4 py-2.5 text-[14.5px] leading-relaxed text-slate-800 shadow-sm ring-1 ring-slate-200">{text}</div>
    </div>
  );
}

const cardBox = 'rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_-20px_rgba(15,23,42,0.35)]';

/** Resumen del día: números que se tocan para preguntarle a ATARIA, y tareas. */
function SummaryCard({
  summary,
  firstName,
  firstToday,
  onAsk,
  className = '',
  tour,
}: {
  tour?: string;
  summary: SellerDailySummaryRecord;
  firstName: string;
  firstToday: boolean;
  onAsk: (question: string) => void;
  className?: string;
}) {
  const stats = [
    { value: summary.newRequests, label: 'Solicitudes nuevas', short: 'Solicitudes', ask: '¿Qué solicitudes nuevas tengo?', icon: 'file' as const },
    { value: summary.unreadMessages, label: 'Mensajes sin leer', short: 'Mensajes', ask: 'Mensajes sin leer', icon: 'chat' as const },
    { value: summary.quotesToFollow, label: 'Cotizaciones para seguir', short: 'Cotizaciones', ask: 'Cotizaciones para seguir', icon: 'tag' as const },
    { value: summary.ordersToUpdate, label: 'Pedidos para actualizar', short: 'Pedidos', ask: '¿Qué pedidos tengo que actualizar?', icon: 'box' as const },
  ];
  return (
    <section className={`${cardBox} p-3 text-left sm:p-5 ${className}`} data-tour={tour}>
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" className="h-8 w-8 shrink-0 object-contain sm:h-10 sm:w-10" src="/botatar.png?v=3" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase sm:text-[12px] tracking-[0.12em] text-indigo-600">{firstToday ? 'Tu resumen del día' : 'Resumen de hoy'}</p>
          <p className="mt-0.5 text-[13.5px] leading-snug text-slate-800 sm:text-[15px]">{summarySpeech(firstName, summary)}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5 sm:mt-4 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-4">
        {stats.map((stat) => (
          <button
            className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center transition sm:flex-row sm:gap-3 sm:px-3.5 sm:py-3 sm:text-left hover:border-indigo-300 hover:bg-indigo-50 ${stat.value ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white'}`}
            key={stat.label}
            onClick={() => onAsk(stat.ask)}
            type="button"
          >
            <span className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:flex ${stat.value ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
              <Icon className="h-[18px] w-[18px]" name={stat.icon} />
            </span>
            <span className="min-w-0">
              <span className={`block text-[20px] font-extrabold leading-none sm:text-[22px] ${stat.value ? 'text-indigo-700 sm:text-slate-950' : 'text-slate-950'}`}>{stat.value}</span>
              <span className="mt-1 block text-[11px] leading-tight text-slate-600 sm:hidden">{stat.short}</span>
              <span className="mt-1 hidden text-[12.5px] leading-tight text-slate-600 sm:block">{stat.label}</span>
            </span>
          </button>
        ))}
      </div>
      {summary.tasks.length ? (
        <ul className="mt-3 hidden divide-y divide-slate-100 rounded-xl border border-slate-200 sm:block">
          {summary.tasks.slice(0, 4).map((task) => (
            <li key={task.id}>
              <Link className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50" href={task.href}>
                <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-slate-900">{task.title}</span>
                  {task.detail ? <span className="block truncate text-[12.5px] text-slate-500">{task.detail}</span> : null}
                </span>
                <span className="text-indigo-600">
                  <Icon className="h-4 w-4" name="arrow" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function shortDate(value?: string | null) {
  return value ? new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' }).format(new Date(value)) : '';
}

const QUOTE_STATUS: Record<string, { label: string; className: string }> = {
  SUBMITTED: { label: 'Esperando respuesta', className: 'bg-amber-50 text-amber-700' },
  AWARDED: { label: 'Aceptada', className: 'bg-emerald-50 text-emerald-700' },
  REJECTED: { label: 'Rechazada', className: 'bg-rose-50 text-rose-700' },
  DRAFT: { label: 'Borrador', className: 'bg-slate-100 text-slate-600' },
  WITHDRAWN: { label: 'Retirada', className: 'bg-slate-100 text-slate-600' },
};

function CardView({
  card,
  firstName,
  token,
  onAsk,
  onQuoteSent,
  onOrderUpdated,
  onDone,
}: {
  card: SellerAdvisorCardRecord;
  firstName: string;
  token: string;
  onAsk: (question: string) => void;
  onQuoteSent: (requestId: string, buyerName: string, updated: boolean) => void;
  onOrderUpdated: (buyerName: string, label: string) => void;
  onDone: (reply: string) => void;
}) {
  switch (card.kind) {
    case 'follow_up':
      return <FollowUpCard item={card.followUp} onDone={onDone} token={token} />;
    case 'document':
      return <DocumentCard document={card.document} />;
    case 'note':
      return <NoteCard note={card.note} onDone={onDone} token={token} />;
    case 'assign':
      return <AssignCard assign={card.assign} onDone={onDone} token={token} />;
    case 'pay_commissions':
      return <PayCommissionsCard onDone={onDone} pay={card.pay} token={token} />;
    case 'invite':
      return <InviteCard invite={card.invite} onDone={onDone} token={token} />;
    case 'representation':
      return <RepresentationCard onDone={onDone} representation={card.representation} token={token} />;
    case 'price_update':
      return <PriceUpdateCard onDone={onDone} token={token} update={card.priceUpdate} />;
  }
  if (card.kind === 'summary') {
    return <SummaryCard firstName={firstName} firstToday={false} onAsk={onAsk} summary={card.summary} />;
  }
  if (card.kind === 'requests') {
    return (
      <ul className={`${cardBox} divide-y divide-slate-100`}>
        {card.items.map((item) => (
          <li className="flex flex-wrap items-center gap-3 px-4 py-3" key={item.id}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Icon name="file" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-semibold text-slate-900">{item.title}</span>
              <span className="block truncate text-[12.5px] text-slate-500">
                {[item.buyerCompanyName, item.city, item.quantity, shortDate(item.createdAt)].filter(Boolean).join(' · ')}
              </span>
            </span>
            {item.quoted ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-600">Ya cotizada</span> : null}
            <span className="flex gap-2">
              {!item.quoted ? (
                <button
                  className="h-9 rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => onAsk(`Armá una cotización para ${item.title}`)}
                  type="button"
                >
                  Armar borrador
                </button>
              ) : null}
              <Link className="inline-flex h-9 items-center rounded-xl bg-indigo-600 px-3.5 text-[13px] font-semibold hover:bg-indigo-700" href={`${BASE}/solicitudes/${item.id}`}>
                <span className="text-white">{item.quoted ? 'Ver' : 'Cotizar'}</span>
              </Link>
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (card.kind === 'conversations') {
    return (
      <ul className="space-y-2.5">
        {card.items.map((item) => (
          <li className={`${cardBox} p-4`} key={item.id}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[12px] font-bold text-white">
                {item.buyerCompanyName.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[14.5px] font-semibold text-slate-900">{item.buyerCompanyName}</span>
                  {item.unreadCount ? (
                    <span className="rounded-full bg-indigo-600 px-1.5 text-[11px] font-bold text-white">{item.unreadCount}</span>
                  ) : null}
                </span>
                <span className="block truncate text-[12.5px] text-slate-500">{item.contextTitle}</span>
                {item.lastMessage ? <span className="mt-1 block text-[13.5px] text-slate-700">«{item.lastMessage}»</span> : null}
              </span>
            </div>
            {item.suggestedReply ? (
              <SuggestedReply conversationId={item.id} initial={item.suggestedReply} token={token} />
            ) : (
              <div className="mt-3 flex justify-end">
                <Link className="inline-flex h-9 items-center rounded-xl bg-indigo-600 px-3.5 text-[13px] font-semibold hover:bg-indigo-700" href={`${BASE}/mensajes?c=${item.id}`}>
                  <span className="text-white">Abrir chat</span>
                </Link>
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  }
  if (card.kind === 'quotes') {
    return (
      <ul className={`${cardBox} divide-y divide-slate-100`}>
        {card.items.map((item) => {
          const status = QUOTE_STATUS[item.status] ?? QUOTE_STATUS.DRAFT;
          return (
            <li key={item.id}>
              <Link className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-slate-50" href={`${BASE}/solicitudes/${item.requestId}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Icon name="tag" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold text-slate-900">{item.title}</span>
                  <span className="block truncate text-[12.5px] text-slate-500">
                    {[item.buyerCompanyName, item.totalLabel, item.validUntil ? `vence ${shortDate(item.validUntil)}` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${status.className}`}>{status.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  if (card.kind === 'quote_draft') {
    return <QuoteDraftCard draft={card.draft} onSent={onQuoteSent} token={token} />;
  }
  if (card.kind === 'order_update') {
    return <OrderUpdateCard onDone={onOrderUpdated} order={card.order} token={token} />;
  }
  if (card.kind === 'commissions') {
    return (
      <div className={cardBox}>
        <ul className="divide-y divide-slate-100">
          {card.items.map((item) => (
            <li className="flex flex-wrap items-center gap-3 px-4 py-3" key={item.sellerName}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[12px] font-bold text-emerald-700">
                {item.sellerName.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-semibold text-slate-900">{item.sellerName}</span>
                <span className="block truncate text-[12.5px] text-slate-500">
                  {item.count} {item.count === 1 ? 'operación' : 'operaciones'} · pagado {item.paidLabel}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">Pendiente</span>
                <span className="block text-[15px] font-bold text-slate-900">{item.pendingLabel}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-slate-100 px-4 py-2.5">
          <Link className="text-[13px] font-semibold text-indigo-600 hover:text-indigo-500" href={`${BASE}/comisiones`}>
            Ver el detalle en Comisiones
          </Link>
        </div>
      </div>
    );
  }
  return (
    <ul className={`${cardBox} divide-y divide-slate-100`}>
      {card.items.map((client) => (
        <li key={client.id}>
          <Link className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50" href={`${BASE}/clientes`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[12px] font-bold text-indigo-700">
              {client.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-semibold text-slate-900">{client.name}</span>
              <span className="block truncate text-[12.5px] text-slate-500">
                {[client.city, client.openRequests ? `${client.openRequests} solicitud${client.openRequests === 1 ? '' : 'es'} abierta${client.openRequests === 1 ? '' : 's'}` : null, client.lastContactAt ? `último contacto ${shortDate(client.lastContactAt)}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="text-indigo-600">
              <Icon className="h-4 w-4" name="arrow" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const parsePrice = parsePriceInput;

/** Respuesta que propone ATARIA: se puede corregir y se manda al chat con un toque. */
function SuggestedReply({ conversationId, initial, token }: { conversationId: string; initial: string; token: string }) {
  const [body, setBody] = useState(initial);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  async function send() {
    if (!body.trim() || state !== 'idle') return;
    setState('sending');
    setError(null);
    try {
      await atarApi.sendConversationMessage(conversationId, { body: body.trim() }, token);
      setState('sent');
    } catch (caught) {
      setState('idle');
      setError(caught instanceof Error && caught.message ? caught.message : 'No se pudo mandar. Probá de nuevo.');
    }
  }
  return (
    <>
      <div className="mt-3 rounded-xl bg-indigo-50 p-3">
        <p className="text-[12px] font-bold text-indigo-700">{state === 'sent' ? 'Respuesta enviada' : 'Respuesta sugerida por ATARIA'}</p>
        {state === 'sent' ? (
          <p className="mt-1 text-[13.5px] leading-snug text-slate-800">{body}</p>
        ) : (
          <textarea
            className="mt-1 w-full resize-none rounded-lg border border-indigo-100 bg-white px-2.5 py-2 text-[13.5px] leading-snug text-slate-800 outline-none focus:border-indigo-500"
            onChange={(event) => setBody(event.target.value)}
            rows={3}
            value={body}
          />
        )}
      </div>
      {error ? <p className="mt-2 text-[12.5px] font-medium text-rose-600">{error}</p> : null}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Link className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50" href={`${BASE}/mensajes?c=${conversationId}`}>
          Abrir chat
        </Link>
        {state !== 'sent' ? (
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-[13px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={!body.trim() || state === 'sending'}
            onClick={() => void send()}
            type="button"
          >
            <Icon className="h-4 w-4" name="send" />
            {state === 'sending' ? 'Enviando…' : 'Enviar'}
          </button>
        ) : null}
      </div>
    </>
  );
}

/** Orden ganada lista para avanzar: hace los pasos en orden con un toque. */
function OrderUpdateCard({ order, token, onDone }: { order: SellerOrderUpdateRecord; token: string; onDone: (buyerName: string, label: string) => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState(0);
  const target = ORDER_STEP_LABEL[order.steps[order.steps.length - 1]];
  async function confirm() {
    if (state !== 'idle') return;
    setState('sending');
    setError(null);
    let done = doneSteps;
    try {
      for (const action of order.steps.slice(done)) {
        await atarApi.updateFulfillment(order.requestId, { action }, token);
        done += 1;
        setDoneSteps(done);
      }
      setState('done');
      onDone(order.buyerCompanyName, target);
    } catch (caught) {
      setState('idle');
      setError(caught instanceof Error && caught.message ? caught.message : 'No pude actualizar el pedido. Probá de nuevo.');
    }
  }
  return (
    <div className={`${cardBox} p-4`}>
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-indigo-600">Actualizar pedido</p>
      <p className="mt-1 break-words text-[16px] font-bold text-slate-950">{order.title}</p>
      <p className="text-[13px] text-slate-500">Para {order.buyerCompanyName}</p>
      <ol className="mt-3 space-y-1.5">
        {order.steps.map((action, index) => (
          <li className="flex items-center gap-2 text-[13.5px] text-slate-700" key={action}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${index < doneSteps ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {index < doneSteps ? '✓' : index + 1}
            </span>
            Marcar {ORDER_STEP_LABEL[action]}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <Link className="inline-flex h-10 items-center rounded-xl border border-slate-200 px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50" href={`${BASE}/solicitudes/${order.requestId}`}>
          Ver pedido
        </Link>
        {state === 'done' ? (
          <span className="inline-flex h-10 items-center rounded-xl bg-emerald-50 px-4 text-[14px] font-semibold text-emerald-700">Pedido {target}</span>
        ) : (
          <button
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={state === 'sending'}
            onClick={() => void confirm()}
            type="button"
          >
            {state === 'sending' ? 'Actualizando…' : `Confirmar: ${target}`}
          </button>
        )}
      </div>
      {error ? <p className="mt-2 text-[12.5px] font-medium text-rose-600">{error}</p> : null}
    </div>
  );
}

const ORDER_STEP_LABEL: Record<SellerOrderUpdateRecord['steps'][number], string> = {
  CONFIRM_ORDER: 'confirmado',
  START_PRODUCTION: 'en producción',
  MARK_DISPATCHED: 'despachado',
  MARK_DELIVERED: 'entregado',
};

/**
 * Borrador de cotización con lo que dictó el vendedor: se corrige acá y se
 * manda con un toque (o se termina en la solicitud si no tiene renglones).
 */
function QuoteDraftCard({ draft, token, onSent }: { draft: SellerQuoteDraftRecord; token: string; onSent: (requestId: string, buyerName: string, updated: boolean) => void }) {
  const [prices, setPrices] = useState<string[]>(() => draft.lines.map((line) => (line.unitPrice ? priceToInput(line.unitPrice) : '')));
  const [unavailable, setUnavailable] = useState<boolean[]>(() => draft.lines.map((line) => Boolean(line.unavailable)));
  const [leadTime, setLeadTime] = useState(draft.leadTimeDays ? String(draft.leadTimeDays) : '');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const currency = draft.lines[0]?.currency ?? 'ARS';
  const canSendHere = draft.lines.length > 0 && draft.lines.every((line) => line.requestItemId);

  /** "Ver solicitud": el formulario de la solicitud arranca con lo que está acá. */
  function handOff() {
    const items: AtariaQuoteHandoff['items'] = {};
    draft.lines.forEach((line, index) => {
      if (!line.requestItemId) return;
      const price = parsePrice(prices[index] ?? '');
      items[line.requestItemId] = { unitPrice: Number.isFinite(price) && price > 0 ? price : null, unavailable: Boolean(unavailable[index]) };
    });
    const lead = Number(leadTime.replace(',', '.'));
    saveQuoteHandoff(draft.requestId, {
      currency,
      leadTimeDays: leadTime.trim() && Number.isFinite(lead) && lead >= 0 ? Math.round(lead) : null,
      notes: draft.notes?.trim() || null,
      items,
    });
  }

  async function send() {
    if (state !== 'idle') return;
    setError(null);
    const lead = leadTime.trim() ? Number(leadTime.replace(',', '.')) : undefined;
    if (lead !== undefined && (!Number.isFinite(lead) || lead < 0)) {
      setError('El plazo tiene que ser un número de días.');
      return;
    }
    const items = draft.lines
      .map((line, index) => {
        const price = parsePrice(prices[index] ?? '');
        const note = line.note?.trim() || undefined;
        if (unavailable[index]) return { requestItemId: line.requestItemId!, availability: 'UNAVAILABLE' as const, note };
        // Una alternativa que ya había ofrecido sigue siéndolo (con su nota).
        if (Number.isFinite(price) && price > 0)
          return { requestItemId: line.requestItemId!, availability: line.alternative ? ('ALTERNATIVE' as const) : ('QUOTED' as const), unitPrice: price, note };
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (!items.length) {
      setError('Poné el precio de al menos un producto, o marcalo como que no lo tenés.');
      return;
    }
    setState('sending');
    try {
      await atarApi.createQuote(
        draft.requestId,
        {
          currency,
          leadTimeDays: lead !== undefined ? Math.round(lead) : undefined,
          technicalComment: draft.notes?.trim() || undefined,
          // Al actualizar, el servidor reemplaza todo: se reenvían las condiciones que tenía.
          paymentTerms: draft.paymentTerms?.trim() || undefined,
          validUntil: draft.validUntil || undefined,
          minimumOrder: draft.minimumOrder ?? undefined,
          items,
        },
        token,
      );
      setState('sent');
      onSent(draft.requestId, draft.buyerCompanyName, Boolean(draft.alreadyQuoted));
    } catch (caught) {
      setState('idle');
      setError(caught instanceof Error && caught.message ? caught.message : 'No se pudo mandar la cotización. Probá de nuevo.');
    }
  }
  return (
    <div className={`${cardBox} p-4`}>
      <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-indigo-600">{draft.changes ? 'Modificar cotización enviada' : 'Borrador de cotización'}</p>
      <p className="mt-1 text-[16px] font-bold text-slate-950">{draft.title}</p>
      <p className="text-[13px] text-slate-500">Para {draft.buyerCompanyName}</p>
      <div className="mt-3 space-y-2">
        {draft.lines.map((line, index) => (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5" key={`${line.product}-${index}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-slate-900">{line.product}</span>
              <span className="block text-[12.5px] text-slate-500">{line.quantity}</span>
            </span>
            {unavailable[index] ? (
              <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[12px] font-semibold text-slate-600">No lo tenemos</span>
            ) : (
              <label className="flex items-center gap-2 text-[12.5px] text-slate-600">
                Precio unitario ({line.currency})
                <input
                  className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-2.5 text-[14px] text-slate-900 outline-none focus:border-indigo-500"
                  disabled={state !== 'idle'}
                  inputMode="decimal"
                  onChange={(event) => setPrices((current) => current.map((value, i) => (i === index ? event.target.value : value)))}
                  placeholder={line.currency}
                  value={prices[index] ?? ''}
                />
              </label>
            )}
            {canSendHere && state === 'idle' ? (
              <button
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-slate-600 transition hover:border-slate-400 hover:bg-slate-50"
                onClick={() => setUnavailable((current) => current.map((value, i) => (i === index ? !value : value)))}
                type="button"
              >
                {unavailable[index] ? 'Sí lo tenemos' : 'No lo tenemos'}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-[13px] text-slate-600">
          Plazo de entrega
          <input
            className="h-9 w-20 rounded-lg border border-slate-200 bg-white px-2.5 text-[14px] text-slate-900 outline-none focus:border-indigo-500"
            inputMode="numeric"
            disabled={state !== 'idle'}
            onChange={(event) => setLeadTime(event.target.value)}
            placeholder="días"
            value={leadTime}
          />
          días
        </label>
        {canSendHere ? (
          <span className="flex flex-wrap items-center gap-2">
            <Link className="inline-flex h-10 items-center rounded-xl border border-slate-200 px-3.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50" href={`${BASE}/solicitudes/${draft.requestId}`} onClick={state === 'sent' ? undefined : handOff}>
              Ver solicitud
            </Link>
            {state === 'sent' ? (
              <span className="inline-flex h-10 items-center rounded-xl bg-emerald-50 px-4 text-[14px] font-semibold text-emerald-700">Cotización enviada</span>
            ) : (
              <button
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                disabled={state === 'sending'}
                onClick={() => void send()}
                type="button"
              >
                <Icon className="h-4 w-4" name="send" />
                {state === 'sending' ? 'Enviando…' : draft.alreadyQuoted ? 'Actualizar cotización' : 'Enviar cotización'}
              </button>
            )}
          </span>
        ) : (
          <Link className="inline-flex h-10 items-center rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold hover:bg-indigo-700" href={`${BASE}/solicitudes/${draft.requestId}`} onClick={handOff}>
            <span className="text-white">Revisar y enviar</span>
          </Link>
        )}
      </div>
      {draft.changes?.length ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">Cambia: {draft.changes.join(' · ')}</p>
      ) : null}
      {[
        draft.paymentTerms ? `Pago: ${draft.paymentTerms}` : null,
        draft.validUntil ? `Vale hasta el ${shortDate(draft.validUntil)}` : null,
        draft.minimumOrder ? `Pedido mínimo: ${draft.minimumOrder.toLocaleString('es-AR')}` : null,
        draft.notes ? `Comentario: ${draft.notes}` : null,
      ]
        .filter(Boolean)
        .map((text) => (
          <p className="mt-1.5 text-[12.5px] text-slate-500" key={text}>
            {text}
          </p>
        ))}
      {error ? <p className="mt-2 text-[12.5px] font-medium text-rose-600">{error}</p> : null}
    </div>
  );
}

/** Panel de voz sobre la barra de escribir (igual al del comprador, en los colores de ventas). */
function VoiceStage({
  tone,
  mood,
  getLevel,
  seconds,
  transcribing,
  lastReply,
  showCharacter,
  onCancel,
  onDone,
  onSilence,
}: {
  tone: AtariaTone;
  mood: AtariaMood;
  getLevel: () => number | null;
  seconds: number;
  transcribing: boolean;
  lastReply: string;
  showCharacter: boolean;
  onCancel: () => void;
  onDone: () => void;
  onSilence: () => void;
}) {
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const text =
    mood === 'listening'
      ? { title: 'Te escucho…', detail: 'Decime qué necesitás. Cuando termines, tocá «Listo».' }
      : mood === 'speaking'
        ? { title: 'ATARIA te está respondiendo', detail: lastReply }
        : { title: 'Pensando…', detail: transcribing ? 'Estoy entendiendo tu audio.' : 'Estoy buscando lo que me pediste.' };
  return (
    <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-[22px] border border-slate-200 bg-white p-3 pr-4 shadow-[0_18px_44px_-20px_rgb(var(--accent-rgb)/0.45)] sm:flex-nowrap sm:gap-6 sm:p-4 sm:pr-5">
      {showCharacter ? <AtariaCharacter className="-my-1 w-[72px] sm:w-[104px]" getLevel={getLevel} mood={mood} tone={tone} /> : null}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-[17px] font-bold leading-tight text-slate-950 sm:text-[20px]">
          {mood === 'listening' ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" /> : null}
          {text.title}
          {mood === 'listening' ? <span className="whitespace-nowrap text-[14px] font-semibold tabular-nums text-rose-600">{time}</span> : null}
        </p>
        <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-slate-600 sm:text-[15px]">{text.detail}</p>
      </div>
      {mood === 'listening' ? (
        <div className="flex w-full shrink-0 items-center justify-end gap-2 sm:w-auto">
          <button className="h-11 rounded-xl px-3 text-[14px] font-semibold text-slate-600 hover:bg-slate-50" onClick={onCancel} type="button">
            Cancelar
          </button>
          <button className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-[14.5px] font-semibold text-white hover:bg-indigo-700 sm:flex-none" onClick={onDone} type="button">
            <Icon className="h-4 w-4" name="stop" />
            Listo
          </button>
        </div>
      ) : mood === 'speaking' ? (
        <button className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-[14.5px] font-semibold text-slate-800 hover:bg-slate-50 sm:w-auto" onClick={onSilence} type="button">
          <Icon className="h-4 w-4" name="mute" />
          Silenciar
        </button>
      ) : null}
    </div>
  );
}


/** "Pedidos en proceso" en el inicio: botón ancho con la cantidad que necesita atención. */
function InProcessButton({ count, onClick }: { count: number | null; onClick: () => void }) {
  const pending = (count ?? 0) > 0;
  return (
    <button
      className={`group mt-5 flex w-full max-w-[1065px] items-center gap-3 rounded-2xl border-2 bg-white px-4 py-3 text-left shadow-[0_10px_24px_-16px_rgba(15,23,42,0.45)] transition hover:-translate-y-0.5 sm:mt-6 sm:gap-4 sm:px-5 [@media(max-height:960px)]:mt-4 ${pending ? 'border-amber-300 hover:border-amber-400' : 'border-indigo-200 hover:border-indigo-400'}`}
      onClick={onClick}
      type="button"
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${pending ? 'bg-amber-100 text-amber-800' : 'bg-indigo-50 text-indigo-600'}`}>
        <Icon className="h-6 w-6" name="box" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-bold text-slate-950 sm:text-[18px]">Pedidos en proceso</span>
        <span className="block text-[13.5px] leading-snug text-slate-600 sm:text-[14.5px]">
          {count === null ? 'Órdenes para despachar y remitos sin confirmar' : pending ? `${count === 1 ? '1 pedido necesita' : `${count} pedidos necesitan`} tu atención` : 'Todo al día: no hay pedidos trabados'}
        </span>
      </span>
      {pending ? <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[15px] font-extrabold text-white">{count}</span> : null}
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 transition group-hover:translate-x-0.5">
        <Icon className="h-5 w-5" name="arrow" />
      </span>
    </button>
  );
}

/** Lista de "Pedidos en proceso": cada pedido con el motivo y un botón para abrirlo. */
function InProcessList({ orders }: { orders: InProcessOrderRecord[] }) {
  return (
    <div className="space-y-2">
      {orders.map((order) => (
        <div
          className={`flex flex-col gap-2 rounded-2xl border-2 bg-white p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4 ${order.reason === 'dispatch' ? 'border-amber-200' : 'border-sky-200'}`}
          key={`${order.requestId}-${order.deliveryCode ?? 'saldo'}`}
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${order.reason === 'dispatch' ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'}`}>
                {order.reason === 'dispatch' ? 'Falta despachar' : 'Falta confirmación del cliente'}
              </span>
              {order.traceCode ? <span className="text-[12px] font-semibold text-slate-500">{order.traceCode}</span> : null}
            </p>
            <p className="mt-1 truncate text-[15px] font-semibold text-slate-900">{order.title}</p>
            <p className="text-[13px] text-slate-600">
              {order.counterpart} · {order.label}
              {order.days > 0 ? ` · hace ${order.days === 1 ? '1 día' : `${order.days} días`}` : ' · hoy'}
            </p>
          </div>
          <Link
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-[14px] font-semibold text-white transition hover:bg-indigo-700"
            href={order.href}
          >
            {order.reason === 'dispatch' ? 'Informar despacho' : 'Ver la entrega'} →
          </Link>
        </div>
      ))}
    </div>
  );
}
