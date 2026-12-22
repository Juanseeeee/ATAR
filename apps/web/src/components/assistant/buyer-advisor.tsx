'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import LocationPicker, { localityLabel } from '@/components/location/location-picker';
import { Bubble, primaryButton, secondaryButton } from '@/components/new-request/flow-screens';
import Stars from '@/components/ui/stars';
import {
  atarApi,
  type AdvisorBuyerSellerRecord,
  type HomeBriefingRecord,
  type AdvisorContactRecord,
  type AdvisorDispatchRecord,
  type AdvisorLineRecord,
  type AdvisorLineView,
  type AdvisorLocationRecord,
  type AdvisorOptionsRecord,
  type AdvisorReceivedQuotesRecord,
  type AdvisorRequestActionRecord,
  type AdvisorRatingRecord,
  type AdvisorRequestEditRecord,
  type AdvisorDocumentRecord,
  type AdvisorRanking,
  type AdvisorState,
  type AdvisorSupplierRecord,
  type AdvisorSupplierSellersRecord,
  type AdvisorTurnRecord,
  type LocalityRecord,
} from '@/lib/atar-api';
import { DocumentPdfButton } from '@/components/documents/document-pdf-button';
import { IssueOrderDialog } from '@/components/orders/issue-order-dialog';
import { emptyDraft, newLine, saveDraft } from '@/lib/new-request';
import { getDefaultUnit } from '@/lib/request-units';
import { AtariaShowcase, AtarBrand, FitToHeight, HomeWaves, ProfileTalkCard, ProfileWriteCard } from './advisor-home';
import { briefingItems, pickHomeItems } from './home-briefing';
import AtariaCharacter, { type AtariaMood } from './ataria-character';
import { blobToBase64, errorText, prepareImage, useVoiceIO, type PreparedImage } from './use-voice-io';

/**
 * Pantalla principal del comprador: un chat con ATARIA, la asesora de compras.
 *
 * El comprador cuenta lo que necesita como se lo diría a su vendedor (por
 * voz, escrito, con una foto o el PDF de un pedido anterior). ATARIA arma un
 * renglón por producto con la ficha de su familia, pregunta lo que falta y,
 * con la ficha completa, le ofrece ver los proveedores más cercanos, los de
 * mejor precio de referencia o los mejor calificados. Le muestra los 5 mejores
 * y le prepara el mensaje de pedido de cotización para el vendedor que elija.
 * Nada se manda sin que el comprador toque "Enviar".
 */

const STORAGE_KEY = 'atar:buyer:advisor';
const MAX_PDF_BYTES = 8 * 1024 * 1024;
/** A cuántos proveedores se puede pedir cotización de una vez. */
const MAX_QUOTE_SUPPLIERS = 10;

const RANKING_TEXT: Record<AdvisorRanking, { title: string; ask: string }> = {
  nearest: { title: 'Los más cercanos', ask: 'Mostrame los más cercanos' },
  cheapest: { title: 'Mejor precio', ask: 'Mostrame los de mejor precio' },
  top_rated: { title: 'Mejor calificados', ask: 'Mostrame los mejor calificados' },
};

type Entry =
  | { id: string; kind: 'text'; role: 'user' | 'assistant'; text: string; imageUrl?: string; fileName?: string }
  | { id: string; kind: 'order'; lines: AdvisorLineView[] }
  | { id: string; kind: 'options'; lines: AdvisorLineView[]; options: AdvisorOptionsRecord }
  | { id: string; kind: 'suppliers'; ranking: AdvisorRanking | null; suppliers: AdvisorSupplierRecord[]; preselected?: string[]; message: string; sentRequestId?: string }
  | { id: string; kind: 'sellers'; choices: AdvisorBuyerSellerRecord[]; sentRequestId?: string }
  | { id: string; kind: 'dispatched'; result: AdvisorDispatchRecord }
  | { id: string; kind: 'location' }
  | { id: string; kind: 'contact'; contact: AdvisorContactRecord; sentConversationId?: string }
  | { id: string; kind: 'matches'; matches: NonNullable<AdvisorTurnRecord['supplierMatches']> }
  | { id: string; kind: 'received'; received: AdvisorReceivedQuotesRecord; awardedQuoteId?: string }
  | { id: string; kind: 'request-action'; action: AdvisorRequestActionRecord; done?: boolean }
  | { id: string; kind: 'rating'; rating: AdvisorRatingRecord; done?: boolean }
  | { id: string; kind: 'request-edit'; edit: AdvisorRequestEditRecord; done?: boolean }
  | { id: string; kind: 'document'; document: AdvisorDocumentRecord }
  | { id: string; kind: 'no-suppliers'; lines: AdvisorLineView[] };

type Attachment = { image?: PreparedImage; pdf?: { data: string; name: string } };

const EMPTY_STATE: AdvisorState = { lines: [], location: null, lastRanking: null, shownSuppliers: [] };

let counter = 0;
function newId() {
  counter += 1;
  return `e${Date.now().toString(36)}${counter}`;
}

function formatPrice(value: number, currency: string) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: value < 100 ? 2 : 0 }).format(value);
}

function lineAmount(line: AdvisorLineRecord) {
  return line.quantity ? `${line.quantity.toLocaleString('es-AR')} ${line.unit || 'unidades'} de ` : '';
}

function lineSpecs(line: AdvisorLineRecord) {
  return Object.entries(line.specs)
    .filter(([, value]) => value.trim())
    .map(([field, value]) => `${field}: ${value}`)
    .join('; ');
}

/** Mismo formato que arma el servidor (por si el comprador elige una empresa de una lista). */
function genericMessage(lines: AdvisorLineRecord[]) {
  if (!lines.length) return 'Hola, quería hacerles una consulta.';
  const closing = '¿Me pasás precio, plazo de entrega y condiciones de pago? Gracias.';
  if (lines.length === 1) {
    const [line] = lines;
    const specs = lineSpecs(line);
    return [`Hola, quiero pedir una cotización de ${lineAmount(line)}${line.product}.`, specs ? `Especificaciones: ${specs}.` : '', line.notes, closing]
      .filter(Boolean)
      .join('\n');
  }
  return [
    'Hola, quiero pedir una cotización de:',
    ...lines.map((line, index) => {
      const specs = lineSpecs(line);
      return `${index + 1}. ${lineAmount(line)}${line.product}${specs ? ` — ${specs}` : ''}${line.notes ? ` (${line.notes})` : ''}`;
    }),
    closing,
  ].join('\n');
}

/** Lo que se manda al servidor: sin la ficha ni los faltantes (los recalcula él). */
function toRecord(line: AdvisorLineView | AdvisorLineRecord): AdvisorLineRecord {
  return {
    product: line.product,
    family: line.family,
    category: line.category,
    quantity: line.quantity,
    unit: line.unit,
    specs: line.specs,
    notes: line.notes,
  };
}

/** Faltantes después de que el comprador edita un renglón (misma regla que el servidor). */
function recomputeMissing(line: AdvisorLineView): AdvisorLineView {
  const strict = line.fields.some((field) => field.required);
  const missing: string[] = [];
  if (line.quantity === null) missing.push('Cantidad');
  if (strict && line.quantity !== null && !line.unit.trim()) missing.push('Unidad');
  for (const field of line.fields) {
    if (field.required && !line.specs[field.label]?.trim()) missing.push(field.label);
  }
  return { ...line, missing };
}

function sameLines(a: AdvisorLineRecord[], b: AdvisorLineRecord[]) {
  return JSON.stringify(a.map(toRecord)) === JSON.stringify(b.map(toRecord));
}

function Icon({
  name,
  className = 'h-5 w-5',
}: {
  name:
    | 'mic' | 'stop' | 'camera' | 'send' | 'speaker' | 'mute' | 'keyboard' | 'pin' | 'tag' | 'star' | 'check' | 'chat' | 'plus' | 'file' | 'clip' | 'pencil' | 'trash'
    | 'upload';
  className?: string;
}) {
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
    keyboard: (
      <>
        <rect height="12" rx="2" width="20" x="2" y="6" />
        <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </>
    ),
    tag: (
      <>
        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
        <path d="M7.5 7.5h.01" />
      </>
    ),
    star: <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    chat: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    clip: <path d="m21 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a2 2 0 0 1-2.8-2.8l7.9-7.9" />,
    pencil: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
    trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
    file: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
    upload: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M12 18v-7M9 14l3-3 3 3" />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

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

/** Lo que el comprador busca, resumido para el encabezado de las tarjetas. */
function orderSummary(lines: AdvisorLineRecord[]) {
  if (lines.length !== 1) return `Tu pedido de ${lines.length} renglones`;
  const [line] = lines;
  const amount = line.quantity ? `${line.quantity.toLocaleString('es-AR')} ${line.unit} · ` : '';
  const specs = Object.values(line.specs).filter(Boolean).slice(0, 3).join(' · ');
  return `${amount}${line.product}${specs ? ` · ${specs}` : ''}`;
}

export default function BuyerAdvisor({ initialQuery = '', atariaPrompt = '' }: { initialQuery?: string; atariaPrompt?: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const firstName = session?.user.firstName ?? '';

  const [entries, setEntries] = useState<Entry[]>([]);
  const [state, setState] = useState<AdvisorState>(EMPTY_STATE);
  const [busy, setBusy] = useState<'thinking' | 'ranking' | 'sending' | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Festejo de ATARIA cuando sale un pedido (dura un par de segundos).
  const [celebrating, setCelebrating] = useState(false);
  const celebrateTimerRef = useRef<number | null>(null);
  const celebrate = useCallback(() => {
    if (celebrateTimerRef.current) window.clearTimeout(celebrateTimerRef.current);
    setCelebrating(true);
    celebrateTimerRef.current = window.setTimeout(() => setCelebrating(false), 2200);
  }, []);
  useEffect(
    () => () => {
      if (celebrateTimerRef.current) window.clearTimeout(celebrateTimerRef.current);
    },
    [],
  );
  const [restored, setRestored] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  const entriesRef = useRef(entries);

  useEffect(() => {
    stateRef.current = state;
    entriesRef.current = entries;
  }, [state, entries]);

  // Si vuelve del chat con un vendedor, la conversación sigue donde estaba.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { entries: Entry[]; state: AdvisorState };
          // Conversaciones guardadas con la versión anterior (un solo producto, sin renglones): se descartan.
          if (Array.isArray(parsed.entries) && Array.isArray(parsed.state?.lines)) {
            setEntries(parsed.entries);
            setState({ ...EMPTY_STATE, ...parsed.state });
          }
        }
      } catch {
        // Sin almacenamiento o dato viejo: se empieza de cero.
      }
      setRestored(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      // Las fotos (blob:) no sobreviven a la recarga: se guardan sin la vista previa.
      const storable = entries.map((entry) => (entry.kind === 'text' && entry.imageUrl ? { ...entry, imageUrl: undefined } : entry));
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ entries: storable.slice(-80), state }));
    } catch {
      // Sin almacenamiento: la conversación vive solo en esta pantalla.
    }
  }, [entries, state, restored]);

  useEffect(() => {
    if (entries.length) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries, busy]);

  // Pendientes del comprador (cotizaciones, órdenes, entregas): botones del inicio.
  const [briefing, setBriefing] = useState<HomeBriefingRecord | null>(null);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getHomeBriefing('buyer', token)
      .then((value) => {
        if (!cancelled) setBriefing(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  // La ubicación guardada de la empresa: para que "más cercanos" no la pida de nuevo.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getCompanyLocation('buyer', token)
      .then((company) => {
        if (cancelled || !company.localityId || !company.city) return;
        setState((current) =>
          current.location
            ? current
            : { ...current, location: { localityId: company.localityId!, label: localityLabel({ name: company.city!, province: company.province ?? company.city! }) } },
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Búsqueda que llega desde la barra superior: arranca una conversación nueva con eso.
  const handledQueryRef = useRef('');
  useEffect(() => {
    if (!restored || !token || !initialQuery || handledQueryRef.current === initialQuery) return;
    handledQueryRef.current = initialQuery;
    router.replace('/dashboard/comprador', { scroll: false });
    entriesRef.current = [];
    const timer = window.setTimeout(() => {
      setEntries([]);
      setState((current) => ({ ...EMPTY_STATE, location: current.location }));
      stateRef.current = { ...EMPTY_STATE, location: stateRef.current.location };
      void sendTurn(initialQuery);
    }, 0);
    return () => window.clearTimeout(timer);
    // sendTurn usa refs: no hace falta como dependencia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, token, initialQuery, router]);

  // Llegó desde un aviso ("Resolver con ATARIA"): se lo pide sin borrar la charla en curso.
  const handledAtariaRef = useRef('');
  useEffect(() => {
    if (!restored || !token || !atariaPrompt || handledAtariaRef.current === atariaPrompt) return;
    handledAtariaRef.current = atariaPrompt;
    router.replace('/dashboard/comprador', { scroll: false });
    const timer = window.setTimeout(() => void sendTurn(atariaPrompt), 0);
    return () => window.clearTimeout(timer);
    // sendTurn usa refs: no hace falta como dependencia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, token, atariaPrompt, router]);

  const append = useCallback((...next: Entry[]) => setEntries((current) => [...current, ...next]), []);

  // La charla en curso empezó por voz: el panel de voz acompaña hasta que
  // ATARIA termina de responder.
  const [voiceTurn, setVoiceTurn] = useState(false);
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

  /** Muestra lo que devolvió el servidor (por Claude o por un botón). */
  function showResult(result: {
    reply: string;
    lines?: AdvisorLineView[];
    offerExits?: boolean;
    sellerChoices?: AdvisorBuyerSellerRecord[] | null;
    location?: AdvisorLocationRecord | null;
    ranking?: AdvisorRanking | null;
    options?: AdvisorOptionsRecord | null;
    suppliers?: AdvisorSupplierRecord[] | null;
    preselected?: string[] | null;
    needsLocation?: boolean;
    noSuppliers?: boolean;
    message?: string;
    contact?: AdvisorContactRecord | null;
    supplierMatches?: AdvisorTurnRecord['supplierMatches'];
    receivedQuotes?: AdvisorReceivedQuotesRecord | null;
    requestAction?: AdvisorRequestActionRecord | null;
    rating?: AdvisorRatingRecord | null;
    requestEdit?: AdvisorRequestEditRecord | null;
    document?: AdvisorDocumentRecord | null;
  }) {
    const previous = stateRef.current.lines;
    const lines = result.lines ?? previous;
    const hasLines = lines.length > 0;
    const next: Entry[] = [];
    if (result.reply) next.push({ id: newId(), kind: 'text', role: 'assistant', text: result.reply });
    // La ficha se vuelve a mostrar si cambió algún renglón, o al final de la
    // charla cuando está lista (con los botones para mandarla).
    if (hasLines && ((result.lines && !sameLines(result.lines, previous)) || result.offerExits)) {
      next.push({ id: newId(), kind: 'order', lines });
    }
    if (result.noSuppliers && hasLines) {
      next.push({ id: newId(), kind: 'no-suppliers', lines });
    } else if (result.needsLocation) {
      next.push({ id: newId(), kind: 'location' });
    } else if (result.suppliers && result.suppliers.length > 0) {
      next.push({
        id: newId(),
        kind: 'suppliers',
        ranking: result.ranking ?? null,
        suppliers: result.suppliers,
        ...(result.preselected?.length ? { preselected: result.preselected } : {}),
        message: result.message ?? genericMessage(lines),
      });
    } else if (result.options && hasLines && !result.ranking) {
      next.push({ id: newId(), kind: 'options', lines, options: result.options });
    } else if (result.options && hasLines && result.ranking && result.suppliers?.length === 0) {
      // Ninguno tenía el dato para ese orden: se ofrecen los otros.
      next.push({ id: newId(), kind: 'options', lines, options: result.options });
    }
    if (result.sellerChoices && hasLines) next.push({ id: newId(), kind: 'sellers', choices: result.sellerChoices });
    if (result.contact) next.push({ id: newId(), kind: 'contact', contact: result.contact });
    if (result.supplierMatches?.length) next.push({ id: newId(), kind: 'matches', matches: result.supplierMatches });
    if (result.receivedQuotes) next.push({ id: newId(), kind: 'received', received: result.receivedQuotes });
    if (result.requestAction) next.push({ id: newId(), kind: 'request-action', action: result.requestAction });
    if (result.rating) next.push({ id: newId(), kind: 'rating', rating: result.rating });
    if (result.requestEdit) next.push({ id: newId(), kind: 'request-edit', edit: result.requestEdit });
    if (result.document) next.push({ id: newId(), kind: 'document', document: result.document });

    stateRef.current = { ...stateRef.current, lines };
    setState((current) => ({
      lines,
      location: result.location ?? current.location,
      lastRanking: result.ranking ?? current.lastRanking,
      shownSuppliers: result.suppliers?.length ? result.suppliers.map((s) => ({ id: s.id, name: s.name })) : current.shownSuppliers,
    }));
    append(...next);
    void voice.speak(result.reply);
  }

  async function sendTurn(userText: string, attachment: Attachment = {}) {
    const { image, pdf } = attachment;
    if (!token) {
      setError('No se encontró la sesión. Volvé a iniciar sesión.');
      return;
    }
    voice.stopSpeaking();
    setError(null);
    const userEntry: Entry = { id: newId(), kind: 'text', role: 'user', text: userText, imageUrl: image?.previewUrl, fileName: pdf?.name };
    const history = [...entriesRef.current, userEntry];
    setEntries(history);
    setBusy('thinking');
    try {
      const result = await atarApi.advisorTurn(
        {
          messages: history
            .filter((entry): entry is Extract<Entry, { kind: 'text' }> => entry.kind === 'text')
            .slice(-40)
            .map((entry) => ({ role: entry.role, text: entry.text })),
          state: { ...stateRef.current, lines: stateRef.current.lines.map((line) => ({ ...toRecord(line), missing: [], fields: [] })) },
          ...(image ? { image: { data: image.data, mediaType: 'image/jpeg' as const } } : {}),
          ...(pdf ? { document: { data: pdf.data, mediaType: 'application/pdf' as const, name: pdf.name } } : {}),
        },
        token,
      );
      showResult(result);
    } catch (caught) {
      setError(errorText(caught, 'No pude procesar tu mensaje. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  async function chooseRanking(ranking: AdvisorRanking, localityId?: string) {
    const lines = stateRef.current.lines;
    if (!lines.length || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    append({ id: newId(), kind: 'text', role: 'user', text: RANKING_TEXT[ranking].ask });
    setBusy('ranking');
    try {
      const result = await atarApi.advisorRank(
        { lines: lines.map(toRecord), ranking, localityId: localityId ?? stateRef.current.location?.localityId },
        token,
      );
      showResult({ ...result, ranking });
    } catch (caught) {
      setError(errorText(caught, 'No pude buscar los proveedores. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  async function pickLocation(locality: LocalityRecord, remember: boolean) {
    const location = { localityId: locality.id, label: localityLabel(locality) };
    setState((current) => ({ ...current, location }));
    stateRef.current = { ...stateRef.current, location };
    if (remember && token) {
      atarApi.setCompanyLocation('buyer', locality.id, token).catch(() => undefined);
    }
    await chooseRanking('nearest', locality.id);
  }

  function startContact(supplier: { id: string; name: string; sellers: string[] }, message: string) {
    voice.stopSpeaking();
    append({ id: newId(), kind: 'contact', contact: { supplierId: supplier.id, supplierName: supplier.name, sellers: supplier.sellers, message } });
  }

  async function sendContact(entryId: string, contact: AdvisorContactRecord, body: string) {
    if (!token || busy || !body.trim()) return;
    setBusy('sending');
    setError(null);
    try {
      const conversation = await atarApi.getOrCreateSupplierInquiry(contact.supplierId, token);
      await atarApi.sendConversationMessage(conversation.id, { body: body.trim() }, token);
      setEntries((current) =>
        current.map((entry) => (entry.id === entryId && entry.kind === 'contact' ? { ...entry, contact: { ...contact, message: body.trim() }, sentConversationId: conversation.id } : entry)),
      );
      const reply = `Listo, le mandé tu pedido a ${contact.supplierName}. Cuando el vendedor responda te llega una notificación; también podés seguir la charla en Mensajes.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
      celebrate();
      void voice.speak(reply);
    } catch (caught) {
      setError(errorText(caught, 'No pude enviar el mensaje. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  /** Lo que contó el comprador en el chat, para que el vendedor tenga el contexto. */
  function buyerSaid() {
    return entriesRef.current
      .filter((entry): entry is Extract<Entry, { kind: 'text' }> => entry.kind === 'text' && entry.role === 'user')
      .map((entry) => entry.text)
      .join(' / ')
      .slice(-1800);
  }

  /** "Pedir cotizaciones": cuántos proveedores hay y cómo verlos (sin pasar por Claude). */
  async function openQuotes() {
    const lines = stateRef.current.lines;
    if (!lines.length || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    append({ id: newId(), kind: 'text', role: 'user', text: 'Quiero pedir cotizaciones a varios proveedores' });
    setBusy('ranking');
    try {
      const result = await atarApi.advisorOptions({ lines: lines.map(toRecord), localityId: stateRef.current.location?.localityId }, token);
      showResult(result);
    } catch (caught) {
      setError(errorText(caught, 'No pude buscar los proveedores. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  /** "Enviar a mi vendedor": los vendedores con los que ya trabajó. */
  async function openMySellers() {
    if (!stateRef.current.lines.length || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    append({ id: newId(), kind: 'text', role: 'user', text: 'Mandáselo a mi vendedor' });
    setBusy('ranking');
    try {
      const choices = await atarApi.advisorMySellers(token);
      const reply = choices.length
        ? 'Elegí a quién se lo mando y tocá Enviar.'
        : 'Todavía no tenés un vendedor en ATAR. Pedí cotizaciones y te muestro los proveedores que trabajan lo que necesitás.';
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply }, { id: newId(), kind: 'sellers', choices });
      void voice.speak(reply);
    } catch (caught) {
      setError(errorText(caught, 'No pude buscar tus vendedores. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  function markSent(entryId: string, requestId: string) {
    setEntries((current) =>
      current.map((entry) => (entry.id === entryId && (entry.kind === 'suppliers' || entry.kind === 'sellers') ? { ...entry, sentRequestId: requestId } : entry)),
    );
  }

  async function sendToSeller(entryId: string, choice: AdvisorBuyerSellerRecord) {
    const lines = stateRef.current.lines;
    if (!lines.length || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      const result = await atarApi.advisorSendToSeller(
        {
          lines: lines.map(toRecord),
          supplierCompanyId: choice.supplierCompanyId,
          sellerUserId: choice.sellerUserId,
          localityId: stateRef.current.location?.localityId,
          buyerSaid: buyerSaid(),
        },
        token,
      );
      markSent(entryId, result.requestId);
      celebrate();
      const reply = `Listo, le mandé tu pedido a ${choice.sellerName} de ${choice.supplierName}, con el PDF, por el chat. Cuando te confirme precio y plazo lo aceptás y queda como orden.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply }, { id: newId(), kind: 'dispatched', result });
      router.push(messagesHref(result));
    } catch (caught) {
      setError(errorText(caught, 'No pude enviar el pedido. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  async function loadSupplierSellers(supplierIds: string[]) {
    if (!token) return [];
    try {
      return await atarApi.advisorSupplierSellers(supplierIds, token);
    } catch (caught) {
      setError(errorText(caught, 'No pude ver los vendedores de esas empresas. Probá de nuevo.'));
      return null;
    }
  }

  // Después de aceptar una cotización: "¿Emitimos la orden de compra?".
  const [issueFor, setIssueFor] = useState<{ requestId: string; supplierName: string } | null>(null);

  /** "Aceptar" en la tarjeta de cotizaciones recibidas: adjudica y pasa a la orden de compra. */
  async function awardQuote(entryId: string, received: AdvisorReceivedQuotesRecord, quoteId: string) {
    const quote = received.quotes.find((item) => item.id === quoteId);
    if (!quote || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      await atarApi.awardQuote(received.requestId, { quoteId }, token);
      setEntries((current) => current.map((entry) => (entry.id === entryId && entry.kind === 'received' ? { ...entry, awardedQuoteId: quoteId } : entry)));
      celebrate();
      const reply = `Listo, aceptaste la cotización de ${quote.supplierName}. Ahora emitimos la orden de compra: sin ella el proveedor no puede empezar.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
      void voice.speak(reply);
      setIssueFor({ requestId: received.requestId, supplierName: quote.supplierName });
    } catch (caught) {
      setError(errorText(caught, 'No pude aceptar la cotización. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  /** "Cancelar solicitud" / "Confirmar recepción" en la tarjeta que dejó ATARIA. */
  async function confirmRequestAction(entryId: string, action: AdvisorRequestActionRecord) {
    if (!token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      if (action.kind === 'cancel_request') {
        await atarApi.cancelRequest(action.requestId, token);
      } else {
        await atarApi.progressRequest(action.requestId, { action: 'CONFIRM_RECEIPT' }, token);
      }
      setEntries((current) => current.map((entry) => (entry.id === entryId && entry.kind === 'request-action' ? { ...entry, done: true } : entry)));
      if (action.kind === 'confirm_receipt') celebrate();
      const reply =
        action.kind === 'cancel_request'
          ? `Listo, cancelé «${action.title}».${action.openQuotes ? ' Les avisé a los proveedores que habían cotizado.' : ''}`
          : `Listo, confirmaste la recepción de «${action.title}» y el pedido quedó cerrado.${action.supplierName ? ` Si querés, después calificá a ${action.supplierName} desde la solicitud.` : ''}`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
      void voice.speak(reply);
    } catch (caught) {
      setError(errorText(caught, action.kind === 'cancel_request' ? 'No pude cancelar la solicitud. Probá de nuevo.' : 'No pude confirmar la recepción. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  function markDone(entryId: string) {
    setEntries((current) => current.map((entry) => (entry.id === entryId && (entry.kind === 'rating' || entry.kind === 'request-edit') ? { ...entry, done: true } : entry)));
  }

  /** "Calificar" en la tarjeta: publica la calificación del proveedor. */
  async function rateSupplier(entryId: string, rating: AdvisorRatingRecord, score: number, comment: string) {
    if (!token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      await atarApi.rateSupplier(rating.supplierCompanyId, { score, comment: comment.trim() || null }, token);
      markDone(entryId);
      const reply = `Listo, calificaste a ${rating.supplierName} con ${score} ${score === 1 ? 'estrella' : 'estrellas'}. ¡Gracias! Les sirve a otros compradores.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
      void voice.speak(reply);
    } catch (caught) {
      setError(errorText(caught, 'No pude publicar la calificación. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  /** "Guardar cambios" en la tarjeta: ajusta cantidades o fecha de la solicitud. */
  async function saveRequestEdit(entryId: string, edit: AdvisorRequestEditRecord) {
    if (!token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      await atarApi.adjustRequest(
        edit.requestId,
        {
          ...(edit.dueDate ? { dueDate: edit.dueDate.to } : {}),
          ...(edit.items.length ? { items: edit.items.map((item) => ({ requestItemId: item.requestItemId, quantity: item.to })) } : {}),
        },
        token,
      );
      markDone(entryId);
      const reply = `Listo, guardé los cambios en «${edit.title}».`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
      void voice.speak(reply);
    } catch (caught) {
      setError(errorText(caught, 'No pude guardar los cambios. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  async function requestQuotes(entryId: string, suppliers: AdvisorSupplierRecord[], sellers: SellerChoice[]) {
    const lines = stateRef.current.lines;
    if (!lines.length || !suppliers.length || !token || busy) return;
    voice.stopSpeaking();
    setError(null);
    setBusy('sending');
    try {
      const result = await atarApi.advisorRequestQuotes(
        {
          lines: lines.map(toRecord),
          supplierCompanyIds: suppliers.map((supplier) => supplier.id),
          sellers,
          localityId: stateRef.current.location?.localityId,
          buyerSaid: buyerSaid(),
        },
        token,
      );
      markSent(entryId, result.requestId);
      celebrate();
      const count = result.recipients.length;
      const reply = `Listo, le pedí cotización a ${count === 1 ? result.recipients[0].supplierName : `${count} proveedores`}: a cada vendedor le llegó el pedido en PDF por el chat. Cuando coticen, los comparás y elegís.`;
      append({ id: newId(), kind: 'text', role: 'assistant', text: reply }, { id: newId(), kind: 'dispatched', result });
      router.push(messagesHref(result));
    } catch (caught) {
      setError(errorText(caught, 'No pude enviar el pedido de cotización. Probá de nuevo.'));
    } finally {
      setBusy(null);
    }
  }

  /** El comprador corrigió la ficha a mano: queda como la versión vigente. */
  function editLines(entryId: string, edited: AdvisorLineView[]) {
    const lines = edited.map(recomputeMissing);
    stateRef.current = { ...stateRef.current, lines };
    setState((current) => ({ ...current, lines }));
    setEntries((current) => current.map((entry) => (entry.id === entryId && entry.kind === 'order' ? { ...entry, lines } : entry)));
  }

  function publishOpenRequest(lines: AdvisorLineRecord[]) {
    voice.stopSpeaking();
    const contactName = [session?.user.firstName, session?.user.lastName].filter(Boolean).join(' ');
    saveDraft({
      ...emptyDraft(),
      step: 2,
      contactName,
      city: stateRef.current.location?.label ?? '',
      products: lines.map((line) =>
        newLine({
          name: line.product,
          category: line.category,
          quantity: line.quantity ? String(line.quantity) : '',
          unit: line.unit || getDefaultUnit(line.category),
          specs: line.specs,
          details: line.notes,
        }),
      ),
    });
    router.push('/dashboard/comprador/solicitudes/nueva?modo=seguir');
  }

  function reset() {
    voice.stopSpeaking();
    setEntries([]);
    setState((current) => ({ ...EMPTY_STATE, location: current.location }));
    setError(null);
    setText('');
  }

  function sendText(value = text) {
    const trimmed = value.trim();
    if (!trimmed || busy) return;
    setVoiceTurn(false);
    setText('');
    void sendTurn(trimmed);
  }

  async function handleFile(file: File | undefined) {
    if (!file || busy) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (isPdf) {
      if (file.size > MAX_PDF_BYTES) {
        setError('El PDF es muy pesado (máximo 8 MB). Mandá solo las páginas del pedido o una foto.');
        return;
      }
      try {
        await sendTurn(`Te mando el PDF «${file.name}».`, { pdf: { data: await blobToBase64(file), name: file.name } });
      } catch {
        setError('No pude abrir ese PDF. Probá con otro o mandá una foto.');
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('Subí una foto (JPG o PNG) o un PDF.');
      return;
    }
    try {
      await sendTurn('Te mando una foto con lo que necesito.', { image: await prepareImage(file) });
    } catch {
      setError('No pude abrir esa foto. Probá con otra o sacala de nuevo.');
    }
  }

  const narrow = useNarrowScreen();
  const unavailable = voice.status?.assistant === false;
  const working = Boolean(busy) || voice.transcribing;
  const started = entries.length > 0;
  // Con algo pendiente, el inicio muestra los pendientes; si no, qué hace ATARIA.
  const buyerHome = briefing?.items.some((item) => item.value > 0) ? pickHomeItems(briefingItems(briefing, sendText)) : [];
  const lastOrderId = [...entries].reverse().find((entry) => entry.kind === 'order')?.id;
  // Panel de voz: mientras graba, entiende el audio, piensa la respuesta de
  // una charla por voz o la dice en voz alta.
  const voiceStage =
    voice.recording || voice.transcribing || voice.speaking || voice.preparingSpeech || (voiceTurn && busy === 'thinking');
  const lastReply = [...entries].reverse().find((entry): entry is Extract<Entry, { kind: 'text' }> => entry.kind === 'text' && entry.role === 'assistant')?.text ?? '';
  // Qué hace ATARIA ahora, según lo que pasa de verdad en la conversación.
  const mood: AtariaMood = voice.recording
    ? 'listening'
    : voice.speaking
      ? 'speaking'
      : voice.transcribing || voice.preparingSpeech || busy
        ? 'thinking'
        : celebrating
          ? 'success'
          : error
            ? 'error'
            : 'idle';

  return (
    <div className={`relative isolate flex w-full flex-col ${started ? 'min-h-[calc(100dvh-76px)] lg:min-h-[calc(100dvh-64px)]' : 'h-[calc(100dvh-76px)] overflow-hidden lg:h-[calc(100dvh-64px)]'} bg-[radial-gradient(1000px_520px_at_50%_-80px,#ffffff_0%,rgba(255,255,255,0)_72%),radial-gradient(900px_700px_at_100%_100%,rgba(31,91,255,0.10),rgba(31,91,255,0)_70%),radial-gradient(700px_500px_at_0%_100%,rgba(31,91,255,0.05),rgba(31,91,255,0)_70%),linear-gradient(180deg,#f7f9fe_0%,#eef2fc_100%)]`}>
    {!started ? <HomeWaves tone="blue" /> : null}
    <div className="relative mx-auto flex min-h-0 w-full max-w-[1180px] flex-1 flex-col px-4 pt-4 lg:px-6">
      {/* Encabezado */}
      <div className={`flex items-center gap-3 ${started ? `sticky top-0 lg:top-16 z-30 -mx-4 -mt-4 justify-between border-b border-slate-200/70 bg-[#f6f8fe]/95 px-4 py-2.5 backdrop-blur-md lg:-mx-6 lg:px-6` : 'absolute right-4 top-3 z-10 justify-end lg:right-6'}`}>
        {started ? (
          <span className="flex items-center gap-2.5 text-[15px] font-semibold text-slate-800">
            <AtariaCharacter className="w-11" getLevel={voice.getLevel} mood={mood} />
            <span className="hidden sm:inline">ATARIA · tu asesora de compras</span>
            <span className="sm:hidden">ATARIA</span>
          </span>
        ) : null}
        <span className="flex items-center gap-1">
          {voice.status?.voice ? (
            <button
              aria-pressed={voice.voiceOn}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-medium text-slate-600 hover:bg-white/80"
              onClick={voice.toggleVoice}
              title={voice.voiceOn ? 'Apagar la voz' : 'Activar la voz'}
              type="button"
            >
              <Icon className="h-4 w-4" name={voice.voiceOn ? 'speaker' : 'mute'} />
              <span className="hidden sm:inline">{voice.voiceOn ? 'Voz activada' : 'Voz apagada'}</span>
            </button>
          ) : null}
          {started ? (
            <button className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-medium text-slate-600 hover:bg-white/80" onClick={reset} type="button">
              <Icon className="h-4 w-4" name="plus" />
              <span className="hidden sm:inline">Nueva búsqueda</span>
              <span className="sm:hidden">Nueva</span>
            </button>
          ) : null}
        </span>
      </div>

      {unavailable ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] text-amber-800">
          El asistente no está disponible en este momento. Podés buscar en{' '}
          <Link className="font-semibold underline" href="/dashboard/comprador/proveedores">
            Proveedores
          </Link>{' '}
          o{' '}
          <Link className="font-semibold underline" href="/dashboard/comprador/solicitudes/nueva">
            armar una solicitud
          </Link>
          .
        </p>
      ) : null}

      {/* Bienvenida (estilo "¿en qué te ayudo?") o la conversación */}
      <div aria-live="polite" className={started ? 'flex-1 py-6' : 'min-h-0 flex-1 py-2'}>
        {!started ? (
          <FitToHeight>
          <div className="mx-auto flex max-w-[1080px] flex-col items-center text-center">
            <AtarBrand tone="blue" />
            <h1 className="mt-2.5 text-[28px] font-extrabold leading-[1.08] tracking-[-0.035em] text-slate-950 sm:mt-5 sm:text-[44px] sm:[@media(max-height:960px)]:mt-3 sm:[@media(max-height:960px)]:text-[38px]">
              {firstName ? `${firstName}, ¿qué necesitás ` : '¿Qué necesitás '}
              <span className="text-[#1847ff]">comprar?</span>
            </h1>
            <p className="mt-2 max-w-[920px] text-[14.5px] leading-relaxed text-slate-600 sm:text-[16px]">
              Contale a ATARIA tu necesidad y te ayuda a armar la solicitud, encontrar proveedores y obtener cotizaciones.
            </p>

            <div className="mt-5 flex w-full justify-center sm:mt-7 [@media(max-height:960px)]:mt-4">
              <AtariaShowcase
                badge={buyerHome.length ? 'Tus pendientes' : 'Qué hace por vos'}
                getLevel={voice.getLevel}
                items={
                  buyerHome.length
                    ? buyerHome
                    : [
                        { text: 'Entiende lo que necesitás' },
                        { text: 'Arma la solicitud por vos' },
                        { text: 'Busca proveedores verificados' },
                        { text: 'Te ayuda a comparar cotizaciones' },
                      ]
                }
                mood={mood}
                subtitle="Tu asistente inteligente de compras industriales"
                tone="blue"
              />
            </div>

            <div className="mt-5 grid w-full max-w-[1065px] gap-3 sm:mt-7 sm:grid-cols-2 sm:gap-4 [@media(max-height:960px)]:mt-4" data-tour="advisor-start">
              <ProfileTalkCard
                tone="blue"
                disabled={unavailable || !voice.canDictate || working}
                icon={<Icon className="h-7 w-7 sm:h-9 sm:w-9" name="mic" />}
                onClick={() => void voice.startRecording()}
                text="Decilo con tu voz, como en un audio"
                title="Hablar con ATARIA"
              />
              <ProfileWriteCard
                tone="blue"
                disabled={unavailable}
                icon={<Icon className="h-7 w-7 sm:h-9 sm:w-9" name="upload" />}
                onClick={() => inputRef.current?.focus()}
                text="Adjuntá una lista, un plano, una foto o un PDF"
                title="Escribir mi pedido"
              />
            </div>

          </div>
          </FitToHeight>
        ) : (
          <div className="mx-auto w-full max-w-[860px] space-y-4">
            {entries.map((entry) => (
              <EntryView
                busy={working}
                editable={entry.id === lastOrderId}
                entry={entry}
                key={entry.id}
                location={state.location}
                onEditLines={(lines) => editLines(entry.id, lines)}
                onOpenQuotes={() => void openQuotes()}
                onOpenSellers={() => void openMySellers()}
                onRequestQuotes={(suppliers, sellers) => void requestQuotes(entry.id, suppliers, sellers)}
                onLoadSellers={loadSupplierSellers}
                onSendToSeller={(choice) => void sendToSeller(entry.id, choice)}
                onChooseRanking={(ranking) => void chooseRanking(ranking)}
                onContact={startContact}
                onOpenChat={(conversationId) => router.push(`/dashboard/comprador/mensajes?c=${conversationId}`)}
                onPickLocation={(locality, remember) => void pickLocation(locality, remember)}
                onPublish={publishOpenRequest}
                onSend={(contact, body) => void sendContact(entry.id, contact, body)}
                onAward={(received, quoteId) => void awardQuote(entry.id, received, quoteId)}
                onRequestAction={(action) => void confirmRequestAction(entry.id, action)}
                onRate={(rating, score, comment) => void rateSupplier(entry.id, rating, score, comment)}
                onSaveEdit={(edit) => void saveRequestEdit(entry.id, edit)}
                lines={state.lines}
              />
            ))}
            {!voiceStage && (busy === 'thinking' || busy === 'ranking' || voice.transcribing) ? (
              <div className="flex items-center gap-2.5 text-[13.5px] text-slate-500">
                <AtariaCharacter className="w-14" mood="thinking" />
                <span className="inline-flex items-center gap-1">
                  {voice.transcribing ? 'Escuchando tu audio' : busy === 'ranking' ? 'Buscando proveedores' : 'Pensando'}
                  <span className="animate-pulse">…</span>
                </span>
              </div>
            ) : null}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Barra para hablar, escribir o mandar una foto */}
      <div data-tour="advisor-composer" className={`z-20 -mx-4 px-4 pb-3 pt-2 lg:-mx-6 lg:px-6 lg:pb-5 ${started ? 'sticky bottom-[76px] bg-gradient-to-t from-[#e9effc] via-[#e9effc]/85 to-transparent pt-4 lg:bottom-0' : 'relative shrink-0'}`}>
        <div className="mx-auto w-full max-w-[1150px]">
        {error ? <p className="mb-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13.5px] text-rose-700">{error}</p> : null}
        {voiceStage ? (
          <VoiceStage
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
          <div className="flex items-end gap-2 rounded-[20px] border border-[#d7e0f5] bg-white p-2 pl-3 shadow-[0_14px_40px_-18px_rgba(15,23,42,0.35)] focus-within:border-[#1f5bff] focus-within:ring-4 focus-within:ring-[#1f5bff]/10">
            <span className="hidden h-12 w-8 shrink-0 items-center justify-center text-slate-400 sm:flex">
              <Icon name="chat" />
            </span>
            <textarea
              className="max-h-36 min-h-[48px] flex-1 resize-none bg-transparent px-1 py-3 text-[16px] outline-none placeholder:text-slate-400 composer-field"
              disabled={unavailable}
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
            <button
              aria-label="Mandar una foto o un PDF"
              className="flex h-12 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              disabled={unavailable || working}
              onClick={() => fileRef.current?.click()}
              title="Mandar una foto o un PDF"
              type="button"
            >
              <Icon name="clip" />
            </button>
            <input
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
              ref={fileRef}
              type="file"
            />
            {voice.canDictate ? (
              <button
                aria-label="Hablar con ATARIA"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-[#d7e0f5] bg-[#f5f8ff] text-[#1f3fae] transition hover:border-[#1f5bff]/50 hover:bg-[#eaf0ff] disabled:opacity-50"
                disabled={unavailable || working}
                onClick={() => void voice.startRecording()}
                title="Hablar con ATARIA"
                type="button"
              >
                <Icon className="h-6 w-6" name="mic" />
              </button>
            ) : null}
            <button
              aria-label="Enviar"
              className="flex h-12 w-[60px] shrink-0 items-center justify-center rounded-[14px] bg-[#1847ff] text-white shadow-[0_8px_20px_-6px_rgba(24,71,255,0.6)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:hover:brightness-100"
              disabled={unavailable || working || !text.trim()}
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
      {issueFor ? (
        <IssueOrderDialog
          justAwarded
          onClose={() => {
            setIssueFor(null);
            append({ id: newId(), kind: 'text', role: 'assistant', text: 'Te queda pendiente emitir la orden de compra: la emitís desde Mis solicitudes cuando quieras. Sin ella el proveedor no puede empezar.' });
          }}
          onIssued={() => {
            setIssueFor(null);
            const reply = 'Orden de compra emitida: le llegó al proveedor por el chat. Te aviso cuando la confirme.';
            append({ id: newId(), kind: 'text', role: 'assistant', text: reply });
            void voice.speak(reply);
          }}
          open
          requestId={issueFor.requestId}
          supplierName={issueFor.supplierName}
          token={token}
        />
      ) : null}
    </div>
  );
}

function quoteMoney(value: number | null, currency: string) {
  if (value === null) return 'A consultar';
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: currency || 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
}

/**
 * Cotizaciones que le llegaron para un pedido: precio, plazo y qué cotizó cada
 * una. Se acepta con un toque (la que pidió por voz viene marcada).
 */
function ReceivedQuotesCard({
  received,
  busy,
  awardedQuoteId,
  onAward,
}: {
  received: AdvisorReceivedQuotesRecord;
  busy: boolean;
  awardedQuoteId?: string;
  onAward: (quoteId: string) => void;
}) {
  const canAward = received.awardable && !awardedQuoteId;
  const choice = received.quotes.find((quote) => quote.id === received.choiceId);
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="border-b border-slate-100 px-4 py-3">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Cotizaciones recibidas</p>
        <p className="mt-0.5 text-[15px] font-bold text-slate-950">{received.title}</p>
      </div>
      {received.quotes.length ? (
        <ul className="divide-y divide-slate-100">
          {received.quotes.map((quote) => {
            const chosen = quote.id === received.choiceId || quote.id === awardedQuoteId;
            const awarded = quote.status === 'AWARDED' || quote.id === awardedQuoteId;
            return (
              <li className={`flex flex-wrap items-center gap-3 px-4 py-3 ${chosen ? 'bg-[#eef2ff]' : ''}`} key={quote.id}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold text-slate-900">{quote.supplierName}</span>
                  <span className="block text-[12.5px] text-slate-500">
                    {[
                      quote.leadTimeDays ? `Entrega en ${quote.leadTimeDays} días` : null,
                      quote.quotedLines < quote.totalLines ? `Cotizó ${quote.quotedLines} de ${quote.totalLines} productos` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Cotización completa'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-[15px] font-bold text-slate-950">{quoteMoney(quote.amount, quote.currency)}</span>
                  {awarded ? (
                    <span className="text-[12px] font-semibold text-emerald-700">Aceptada</span>
                  ) : quote.status === 'REJECTED' ? (
                    <span className="text-[12px] text-slate-500">No elegida</span>
                  ) : null}
                </span>
                <span className="flex w-full justify-end gap-2 sm:w-auto">
                  <Link className={`${secondaryButton} h-9 px-3 text-[13px]`} href={`/dashboard/comprador/cotizaciones/${quote.id}`}>
                    Ver
                  </Link>
                  {canAward && quote.status === 'SUBMITTED' ? (
                    <button
                      className={`${chosen ? primaryButton : secondaryButton} h-9 px-3.5 text-[13px]`}
                      disabled={busy}
                      onClick={() => onAward(quote.id)}
                      type="button"
                    >
                      Aceptar
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-3 text-[13.5px] text-slate-600">Todavía no llegó ninguna. Te avisamos apenas cotice un proveedor.</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
        <span className="text-[12px] text-slate-500">
          {canAward && choice
            ? `Al aceptar la de ${choice.supplierName}, las demás quedan rechazadas.`
            : canAward && received.quotes.length > 1
              ? 'Al aceptar una, las demás quedan rechazadas.'
              : ''}
        </span>
        <Link className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#1f5bff]/40 bg-white px-3.5 py-2 text-[13.5px] font-semibold text-[#1f5bff] transition hover:border-[#1f5bff] hover:bg-[#eef3ff]" href={`/dashboard/comprador/solicitudes/${received.requestId}`}>
          Ver la solicitud →
        </Link>
      </div>
    </div>
  );
}

/** Calificación del proveedor: estrellas y comentario, se publica con un toque. */
function RatingCard({
  rating,
  busy,
  done,
  onRate,
}: {
  rating: AdvisorRatingRecord;
  busy: boolean;
  done: boolean;
  onRate: (score: number, comment: string) => void;
}) {
  const [score, setScore] = useState(rating.score ?? rating.previous?.score ?? 0);
  const [comment, setComment] = useState(rating.comment ?? rating.previous?.comment ?? '');
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="px-4 py-3">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{rating.previous ? 'Actualizar calificación' : 'Calificar proveedor'}</p>
        <p className="mt-0.5 break-words text-[15px] font-bold text-slate-950">{rating.supplierName}</p>
        <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Estrellas">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              aria-checked={score === value}
              aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
              className={`text-[28px] leading-none transition ${value <= score ? 'text-amber-400' : 'text-slate-300 hover:text-amber-200'}`}
              disabled={done || busy}
              key={value}
              onClick={() => setScore(value)}
              role="radio"
              type="button"
            >
              ★
            </button>
          ))}
        </div>
        {done ? (
          comment.trim() ? <p className="mt-2 text-[13.5px] text-slate-700">«{comment.trim()}»</p> : null
        ) : (
          <textarea
            className="mt-2 w-full resize-none rounded-lg border border-slate-200 px-2.5 py-2 text-[13.5px] text-slate-800 outline-none focus:border-indigo-500"
            maxLength={1000}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Comentario (opcional): cumplimiento, calidad, atención…"
            rows={2}
            value={comment}
          />
        )}
      </div>
      <div className="flex justify-end border-t border-slate-100 px-4 py-2.5">
        {done ? (
          <span className="inline-flex h-9 items-center rounded-xl bg-emerald-50 px-3.5 text-[13px] font-semibold text-emerald-700">Calificación publicada</span>
        ) : (
          <button className={`${primaryButton} h-9 px-3.5 text-[13px]`} disabled={busy || score < 1} onClick={() => onRate(score, comment)} type="button">
            Calificar
          </button>
        )}
      </div>
    </div>
  );
}

/** Cambio de cantidades o fecha de una solicitud abierta, listo para guardar. */
function RequestEditCard({ edit, busy, done, onSave }: { edit: AdvisorRequestEditRecord; busy: boolean; done: boolean; onSave: () => void }) {
  const date = (value: string) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="px-4 py-3">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Modificar solicitud</p>
        <p className="mt-0.5 break-words text-[15px] font-bold text-slate-950">{edit.title}</p>
        <ul className="mt-2 space-y-1 text-[13.5px] text-slate-700">
          {edit.items.map((item) => (
            <li key={item.requestItemId}>
              {item.product}: <span className="text-slate-400 line-through">{item.from?.toLocaleString('es-AR') ?? 'sin cantidad'}</span> → <strong>{item.to.toLocaleString('es-AR')}{item.unit ? ` ${item.unit}` : ''}</strong>
            </li>
          ))}
          {edit.dueDate ? (
            <li>
              Entrega: {edit.dueDate.from ? <span className="text-slate-400 line-through">{date(edit.dueDate.from)}</span> : 'sin fecha'} → <strong>{date(edit.dueDate.to)}</strong>
            </li>
          ) : null}
        </ul>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-2.5">
        <Link className={`${secondaryButton} h-9 px-3 text-[13px]`} href={`/dashboard/comprador/solicitudes/${edit.requestId}`}>
          Ver la solicitud
        </Link>
        {done ? (
          <span className="inline-flex h-9 items-center rounded-xl bg-emerald-50 px-3.5 text-[13px] font-semibold text-emerald-700">Cambios guardados</span>
        ) : (
          <button className={`${primaryButton} h-9 px-3.5 text-[13px]`} disabled={busy} onClick={onSave} type="button">
            Guardar cambios
          </button>
        )}
      </div>
    </div>
  );
}

/** Cancelar una solicitud o confirmar la recepción: ATARIA lo deja listo, el comprador confirma. */
function RequestActionCard({
  action,
  busy,
  done,
  onConfirm,
}: {
  action: AdvisorRequestActionRecord;
  busy: boolean;
  done: boolean;
  onConfirm: () => void;
}) {
  const cancel = action.kind === 'cancel_request';
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="px-4 py-3">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{cancel ? 'Cancelar solicitud' : 'Confirmar recepción'}</p>
        <p className="mt-0.5 break-words text-[15px] font-bold text-slate-950">{action.title}</p>
        <p className="mt-1 text-[13px] text-slate-600">
          {cancel
            ? action.openQuotes
              ? `${action.openQuotes === 1 ? 'La cotización recibida queda rechazada' : `Las ${action.openQuotes} cotizaciones recibidas quedan rechazadas`} y se avisa a los proveedores. No se puede deshacer.`
              : 'Los proveedores ya no podrán cotizarla. No se puede deshacer.'
            : `Confirmás que recibiste el pedido${action.supplierName ? ` de ${action.supplierName}` : ''}. El pedido queda cerrado.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-2.5">
        <Link className={`${secondaryButton} h-9 px-3 text-[13px]`} href={`/dashboard/comprador/solicitudes/${action.requestId}`}>
          Ver la solicitud
        </Link>
        {done ? (
          <span className="inline-flex h-9 items-center rounded-xl bg-emerald-50 px-3.5 text-[13px] font-semibold text-emerald-700">
            {cancel ? 'Solicitud cancelada' : 'Recepción confirmada'}
          </span>
        ) : (
          <button
            className={`${cancel ? 'inline-flex items-center justify-center rounded-xl bg-rose-600 font-semibold text-white hover:bg-rose-700 disabled:opacity-60' : primaryButton} h-9 px-3.5 text-[13px]`}
            disabled={busy}
            onClick={onConfirm}
            type="button"
          >
            {cancel ? 'Cancelar solicitud' : 'Confirmar recepción'}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Panel de voz sobre la barra de escribir: ATARIA grande escuchando, pensando
 * o hablando, con lo que se puede hacer en cada momento.
 */
function VoiceStage({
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
      ? { title: 'Te escucho…', detail: 'Contame qué necesitás comprar. Cuando termines, tocá «Listo».' }
      : mood === 'speaking'
        ? { title: 'ATARIA te está respondiendo', detail: lastReply }
        : { title: 'Pensando…', detail: transcribing ? 'Estoy entendiendo tu audio.' : 'Estoy armando la respuesta.' };
  return (
    <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-[22px] border border-[#d7e0f5] bg-[linear-gradient(135deg,#ffffff_0%,#f1f5ff_100%)] p-3 pr-4 shadow-[0_18px_44px_-20px_rgba(24,71,255,0.45)] sm:flex-nowrap sm:gap-6 sm:p-4 sm:pr-5">
      {showCharacter ? <AtariaCharacter className="-my-1 w-[72px] sm:w-[104px]" getLevel={getLevel} mood={mood} /> : null}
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
          <button className="h-11 rounded-xl px-3 text-[14px] font-semibold text-slate-600 hover:bg-white" onClick={onCancel} type="button">
            Cancelar
          </button>
          <button className={`${primaryButton} h-11 flex-1 sm:flex-none`} onClick={onDone} type="button">
            <Icon className="h-4 w-4" name="stop" />
            Listo
          </button>
        </div>
      ) : mood === 'speaking' ? (
        <button className={`${secondaryButton} h-11 w-full shrink-0 sm:w-auto`} onClick={onSilence} type="button">
          <Icon className="h-4 w-4" name="mute" />
          Silenciar
        </button>
      ) : null}
    </div>
  );
}



// ---------------------------------------------------------------------------

function EntryView({
  entry,
  busy,
  editable,
  lines,
  location,
  onEditLines,
  onOpenQuotes,
  onOpenSellers,
  onRequestQuotes,
  onLoadSellers,
  onSendToSeller,
  onChooseRanking,
  onPickLocation,
  onContact,
  onSend,
  onOpenChat,
  onPublish,
  onAward,
  onRequestAction,
  onRate,
  onSaveEdit,
}: {
  entry: Entry;
  busy: boolean;
  editable: boolean;
  lines: AdvisorLineView[];
  location: AdvisorLocationRecord | null;
  onEditLines: (lines: AdvisorLineView[]) => void;
  onOpenQuotes: () => void;
  onOpenSellers: () => void;
  onRequestQuotes: (suppliers: AdvisorSupplierRecord[], sellers: SellerChoice[]) => void;
  onLoadSellers: (supplierIds: string[]) => Promise<AdvisorSupplierSellersRecord[] | null>;
  onSendToSeller: (choice: AdvisorBuyerSellerRecord) => void;
  onChooseRanking: (ranking: AdvisorRanking) => void;
  onPickLocation: (locality: LocalityRecord, remember: boolean) => void;
  onContact: (supplier: { id: string; name: string; sellers: string[] }, message: string) => void;
  onSend: (contact: AdvisorContactRecord, body: string) => void;
  onOpenChat: (conversationId: string) => void;
  onPublish: (lines: AdvisorLineRecord[]) => void;
  onAward: (received: AdvisorReceivedQuotesRecord, quoteId: string) => void;
  onRequestAction: (action: AdvisorRequestActionRecord) => void;
  onRate: (rating: AdvisorRatingRecord, score: number, comment: string) => void;
  onSaveEdit: (edit: AdvisorRequestEditRecord) => void;
}) {
  if (entry.kind === 'rating') {
    return <RatingCard busy={busy} done={Boolean(entry.done)} onRate={(score, comment) => onRate(entry.rating, score, comment)} rating={entry.rating} />;
  }
  if (entry.kind === 'request-edit') {
    return <RequestEditCard busy={busy} done={Boolean(entry.done)} edit={entry.edit} onSave={() => onSaveEdit(entry.edit)} />;
  }
  if (entry.kind === 'document') {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-300 bg-white px-4 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-400">{entry.document.label}</span>
          <span className="block break-words text-[14.5px] font-semibold text-slate-900">{entry.document.title}</span>
        </span>
        <DocumentPdfButton id={entry.document.id} kind={entry.document.kind} label="Abrir PDF" variant="solid" />
      </div>
    );
  }
  if (entry.kind === 'request-action') {
    return <RequestActionCard action={entry.action} busy={busy} done={Boolean(entry.done)} onConfirm={() => onRequestAction(entry.action)} />;
  }
  if (entry.kind === 'received') {
    return <ReceivedQuotesCard awardedQuoteId={entry.awardedQuoteId} busy={busy} onAward={(quoteId) => onAward(entry.received, quoteId)} received={entry.received} />;
  }
  if (entry.kind === 'text') {
    return entry.role === 'user' ? (
      <Bubble from="me">
        {entry.fileName ? (
          <span className="mb-2 flex items-center gap-2 rounded-lg bg-white/15 px-2.5 py-1.5 text-[13px] font-semibold">
            <Icon className="h-4 w-4" name="file" />
            {entry.fileName}
          </span>
        ) : null}
        {entry.imageUrl ? (
          // Vista previa local (blob:), no pasa por el optimizador de imágenes.
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="Foto enviada" className="mb-2 max-h-52 rounded-lg object-contain" src={entry.imageUrl} />
        ) : null}
        {entry.text}
      </Bubble>
    ) : (
      <Bubble from="ataria">{entry.text}</Bubble>
    );
  }

  return (
    <div className="pl-0 sm:pl-[46px]">
      {entry.kind === 'order' ? (
        <OrderCard busy={busy} editable={editable} lines={entry.lines} onChange={onEditLines} onOpenQuotes={onOpenQuotes} onOpenSellers={onOpenSellers} />
      ) : null}
      {entry.kind === 'options' ? <OptionsCard busy={busy} lines={entry.lines} location={location} onChoose={onChooseRanking} options={entry.options} /> : null}
      {entry.kind === 'suppliers' ? (
        <SuppliersCard
          busy={busy}
          onContact={(supplier) => onContact(supplier, entry.message)}
          onLoadSellers={onLoadSellers}
          onRequestQuotes={onRequestQuotes}
          preselected={entry.preselected}
          ranking={entry.ranking}
          sent={Boolean(entry.sentRequestId)}
          suppliers={entry.suppliers}
        />
      ) : null}
      {entry.kind === 'sellers' ? (
        <SellersCard busy={busy} choices={entry.choices} onOpenQuotes={onOpenQuotes} onSend={onSendToSeller} sent={Boolean(entry.sentRequestId)} />
      ) : null}
      {entry.kind === 'dispatched' ? <DispatchedCard result={entry.result} /> : null}
      {entry.kind === 'location' ? <LocationCard busy={busy} onPick={onPickLocation} /> : null}
      {entry.kind === 'contact' ? (
        <ContactCard busy={busy} contact={entry.contact} onOpenChat={onOpenChat} onSend={onSend} sentConversationId={entry.sentConversationId} />
      ) : null}
      {entry.kind === 'matches' ? (
        <div className="space-y-2">
          {entry.matches.map((match) => (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-300 bg-white px-4 py-3" key={match.id}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-semibold text-slate-900">{match.name}</span>
                <span className="block truncate text-[12.5px] text-slate-500">
                  {[match.city, match.sellers.length ? `Vendedores: ${match.sellers.slice(0, 3).join(', ')}` : null].filter(Boolean).join(' · ') || 'Proveedor en ATAR'}
                </span>
              </span>
              <button
                className={`${primaryButton} h-9 px-3.5 text-[13px]`}
                disabled={busy}
                onClick={() => onContact(match, genericMessage(lines))}
                type="button"
              >
                Elegir
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {entry.kind === 'no-suppliers' ? (
        <div className="rounded-2xl border border-slate-300 bg-white p-4">
          <p className="text-[14px] text-slate-700">
            Con una solicitud abierta, cualquier proveedor del rubro puede cotizarte{' '}
            <b>{entry.lines.length === 1 ? entry.lines[0].product : `los ${entry.lines.length} productos de tu pedido`}</b>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={primaryButton} disabled={busy} onClick={() => onPublish(entry.lines)} type="button">
              <Icon className="h-4 w-4" name="file" />
              Publicar solicitud abierta
            </button>
            <Link className={secondaryButton} href="/dashboard/comprador/proveedores">
              Ver todos los proveedores
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const UNIT_SUGGESTIONS = ['metros', 'kg', 'unidades', 'toneladas', 'rollos'];

/** "1.500" o "1500,5" (como escribe un argentino) → número; vacío o inválido → null. */
function parseQuantity(text: string) {
  const value = text.trim();
  if (!value) return null;
  const number = Number(value.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * La ficha del pedido: un renglón por producto, con los datos de su familia.
 * Lo que falta se marca en ámbar. Solo la versión más reciente se puede editar.
 */
function OrderCard({
  lines,
  busy,
  editable,
  onChange,
  onOpenQuotes,
  onOpenSellers,
}: {
  lines: AdvisorLineView[];
  busy: boolean;
  editable: boolean;
  onChange: (lines: AdvisorLineView[]) => void;
  onOpenQuotes: () => void;
  onOpenSellers: () => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const pending = lines.reduce((sum, line) => sum + line.missing.length, 0);
  const ready = lines.length > 0 && pending === 0;
  const count = `${lines.length} ${lines.length === 1 ? 'renglón' : 'renglones'}`;

  if (!editable) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/60 px-3.5 py-2 text-[12.5px] text-slate-500">
        <Icon className="h-4 w-4" name="file" />
        Versión anterior de tu pedido · {count}
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-300 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">Tu pedido</p>
          <p className="mt-0.5 text-[14.5px] font-semibold text-slate-900">{count}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}
        >
          {ready ? 'Listo para cotizar' : `Falta${pending === 1 ? '' : 'n'} ${pending} ${pending === 1 ? 'dato' : 'datos'}`}
        </span>
      </div>

      <ol className="mt-3 divide-y divide-slate-100">
        {lines.map((line, index) =>
          editing === index ? (
            <LineEditor
              index={index}
              key={`edit-${index}`}
              line={line}
              onCancel={() => setEditing(null)}
              onRemove={() => {
                setEditing(null);
                onChange(lines.filter((_, i) => i !== index));
              }}
              onSave={(updated) => {
                setEditing(null);
                onChange(lines.map((current, i) => (i === index ? updated : current)));
              }}
            />
          ) : (
            <LineRow busy={busy} index={index} key={`row-${index}`} line={line} onEdit={() => setEditing(index)} />
          ),
        )}
      </ol>

      {lines.length === 0 ? <p className="text-[13.5px] text-slate-500">Sacaste todos los renglones. Contale a ATARIA qué necesitás.</p> : null}

      {lines.length > 0 && editing === null ? (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {!ready ? (
            <p className="mb-2.5 text-[12.5px] text-slate-500">
              Contestale a ATARIA o completá los datos con el lápiz. Si preferís, mandalo igual: el vendedor completa lo que falte.
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition disabled:opacity-50 ${ready ? 'border-[#1f5bff] bg-[#1f5bff] text-white hover:bg-[#1748d6]' : 'border-slate-300 bg-white hover:border-[#1f5bff]'}`}
              disabled={busy}
              onClick={onOpenSellers}
              type="button"
            >
              <Icon className="h-5 w-5" name="send" />
              <span>
                <span className="block text-[14px] font-bold">Enviar a mi vendedor</span>
                <span className={`block text-[12px] ${ready ? 'text-white/80' : 'text-slate-500'}`}>Al vendedor con el que ya trabajás</span>
              </span>
            </button>
            <button
              className="flex items-center gap-3 rounded-xl border border-slate-300 bg-white p-3 text-left transition hover:border-[#1f5bff] disabled:opacity-50"
              disabled={busy}
              onClick={onOpenQuotes}
              type="button"
            >
              <Icon className="h-5 w-5 text-[#1f5bff]" name="tag" />
              <span>
                <span className="block text-[14px] font-bold text-slate-950">Pedir cotizaciones</span>
                <span className="block text-[12px] text-slate-500">La misma ficha a varios proveedores</span>
              </span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LineRow({ line, index, busy, onEdit }: { line: AdvisorLineView; index: number; busy: boolean; onEdit: () => void }) {
  const missing = new Set(line.missing);
  const sheetLabels = new Set(line.fields.map((field) => field.label));
  const chips: { label: string; value: string | null }[] = [
    ...line.fields
      .filter((field) => line.specs[field.label]?.trim() || missing.has(field.label))
      .map((field) => ({ label: field.label, value: line.specs[field.label]?.trim() || null })),
    // Datos que dio el comprador y no están en la ficha (también le sirven al vendedor).
    ...Object.entries(line.specs)
      .filter(([label, value]) => !sheetLabels.has(label) && value.trim())
      .map(([label, value]) => ({ label, value })),
  ];
  const amount =
    line.quantity !== null ? `${line.quantity.toLocaleString('es-AR')} ${line.unit || ''}`.trim() : null;

  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[12px] font-bold text-white">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold text-slate-950">{line.product}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
          {amount ? <span>{amount}</span> : <span className="font-semibold text-amber-700">Falta la cantidad</span>}
          {missing.has('Unidad') ? <span className="font-semibold text-amber-700">· ¿metros o kilos?</span> : null}
          {line.family ? <span className="text-slate-400">· {line.family}</span> : null}
        </p>
        {chips.length ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {chips.map((chip) =>
              chip.value ? (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[12.5px] text-slate-700" key={chip.label}>
                  {chip.label}: <b className="font-semibold">{chip.value}</b>
                </span>
              ) : (
                <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[12.5px] font-semibold text-amber-800" key={chip.label}>
                  Falta: {chip.label}
                </span>
              ),
            )}
          </div>
        ) : null}
        {line.notes ? <p className="mt-1.5 text-[12.5px] text-slate-500">{line.notes}</p> : null}
      </div>
      <button
        aria-label={`Editar renglón ${index + 1}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
        disabled={busy}
        onClick={onEdit}
        title="Editar"
        type="button"
      >
        <Icon className="h-4 w-4" name="pencil" />
      </button>
    </li>
  );
}

const inputClass =
  'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-[14px] text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#1f5bff] focus:ring-2 focus:ring-[#1f5bff]/15';

function LineEditor({
  line,
  index,
  onSave,
  onCancel,
  onRemove,
}: {
  line: AdvisorLineView;
  index: number;
  onSave: (line: AdvisorLineView) => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const baseId = useId();
  const [product, setProduct] = useState(line.product);
  const [quantity, setQuantity] = useState(line.quantity !== null ? line.quantity.toLocaleString('es-AR') : '');
  const [unit, setUnit] = useState(line.unit);
  const [specs, setSpecs] = useState<Record<string, string>>(line.specs);
  const [notes, setNotes] = useState(line.notes);
  const sheetLabels = new Set(line.fields.map((field) => field.label));
  const extraLabels = Object.keys(line.specs).filter((label) => !sheetLabels.has(label));

  function save() {
    const cleanSpecs = Object.fromEntries(
      Object.entries(specs)
        .map(([label, value]) => [label, value.trim()] as const)
        .filter(([, value]) => value),
    );
    onSave({
      ...line,
      product: product.trim() || line.product,
      quantity: parseQuantity(quantity),
      unit: unit.trim(),
      specs: cleanSpecs,
      notes: notes.trim(),
    });
  }

  const field = (label: string, options: string[] | undefined, hint: string | undefined, required: boolean) => {
    const id = `${baseId}-${label}`;
    return (
      <label className="block" key={label}>
        <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">
          {label}
          {required ? <span className="text-amber-700"> *</span> : null}
        </span>
        <input
          className={inputClass}
          list={options?.length ? `${id}-options` : undefined}
          onChange={(event) => setSpecs((current) => ({ ...current, [label]: event.target.value }))}
          placeholder={hint ?? (options?.length ? options.slice(0, 3).join(' / ') : '')}
          value={specs[label] ?? ''}
        />
        {options?.length ? (
          <datalist id={`${id}-options`}>
            {options.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        ) : null}
      </label>
    );
  };

  return (
    <li className="rounded-xl bg-slate-50 p-3 first:mt-0 sm:p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">Renglón {index + 1}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">Producto</span>
          <input className={inputClass} maxLength={160} onChange={(event) => setProduct(event.target.value)} value={product} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">
            Cantidad<span className="text-amber-700"> *</span>
          </span>
          <input className={inputClass} inputMode="decimal" onChange={(event) => setQuantity(event.target.value)} placeholder="Ej.: 1.500" value={quantity} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">Unidad</span>
          <input className={inputClass} list={`${baseId}-units`} maxLength={40} onChange={(event) => setUnit(event.target.value)} placeholder="metros o kg" value={unit} />
          <datalist id={`${baseId}-units`}>
            {UNIT_SUGGESTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </label>
        {line.fields.map((sheetField) => field(sheetField.label, sheetField.options, sheetField.hint, sheetField.required))}
        {extraLabels.map((label) => field(label, undefined, undefined, false))}
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-[12.5px] font-semibold text-slate-600">Notas para el vendedor</span>
          <textarea
            className="min-h-[64px] w-full rounded-lg border border-slate-300 bg-white p-3 text-[14px] text-slate-900 outline-none focus:border-[#1f5bff] focus:ring-2 focus:ring-[#1f5bff]/15"
            maxLength={1000}
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={`${primaryButton} h-10 px-4 text-[13.5px]`} onClick={save} type="button">
          <Icon className="h-4 w-4" name="check" />
          Guardar
        </button>
        <button className={`${secondaryButton} h-10 px-4 text-[13.5px]`} onClick={onCancel} type="button">
          Cancelar
        </button>
        <button className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-rose-600 hover:bg-rose-50" onClick={onRemove} type="button">
          <Icon className="h-4 w-4" name="trash" />
          Quitar renglón
        </button>
      </div>
    </li>
  );
}

function OptionsCard({
  lines,
  options,
  location,
  busy,
  onChoose,
}: {
  lines: AdvisorLineRecord[];
  options: AdvisorOptionsRecord;
  location: AdvisorLocationRecord | null;
  busy: boolean;
  onChoose: (ranking: AdvisorRanking) => void;
}) {
  const many = (count: number, one: string, several: string) => (count === 1 ? one : `Los ${Math.min(5, count) || 5} ${several}`);
  const product =
    lines.length === 1 ? (lines[0].quantity ? `${lines[0].quantity.toLocaleString('es-AR')} ${lines[0].product}` : lines[0].product) : 'tu pedido';
  const cards: { ranking: AdvisorRanking; icon: 'pin' | 'tag' | 'star'; title: string; hint: string; count: number }[] = [
    {
      ranking: 'nearest',
      icon: 'pin',
      title: many(options.nearest.count, 'El más cercano', 'más cercanos'),
      hint: location && !options.nearest.needsLocation ? `a ${location.label}` : 'te pido tu localidad',
      count: options.nearest.count,
    },
    {
      ranking: 'cheapest',
      icon: 'tag',
      title: many(options.cheapest.count, 'El de mejor precio', 'con mejor precio'),
      hint: options.cheapest.count ? `${options.cheapest.count} publicaron precio de referencia` : 'nadie publicó precios todavía',
      count: options.cheapest.count,
    },
    {
      ranking: 'top_rated',
      icon: 'star',
      title: many(options.top_rated.count, 'El mejor calificado', 'mejor calificados'),
      hint: options.top_rated.count ? `${options.top_rated.count} con calificaciones de compradores` : 'sin calificaciones todavía',
      count: options.top_rated.count,
    },
  ];

  return (
    <div className="rounded-2xl border border-slate-300 bg-white p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">
        {options.total} {options.total === 1 ? 'proveedor vende' : 'proveedores venden'} {lines.length > 1 ? 'algo de ' : ''}lo que buscás
      </p>
      <p className="mt-0.5 text-[14.5px] font-semibold text-slate-900">{orderSummary(lines)}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {cards.map((card) => (
          <button
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-[#1f5bff] hover:bg-[#f5f7ff] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200 disabled:hover:bg-transparent"
            disabled={busy || card.count === 0}
            key={card.ranking}
            onClick={() => onChoose(card.ranking)}
            title={`Te muestro ${card.title.toLowerCase()} de ${product}`}
            type="button"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef2ff] text-[#1f5bff]">
              <Icon className="h-[18px] w-[18px]" name={card.icon} />
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold text-slate-900">{card.title}</span>
              <span className="block text-[12px] text-slate-500">{card.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SupplierLogo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  if (logoUrl) {
    // Logos de terceros (URL libre): sin optimizador.
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" src={logoUrl} />;
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
  return <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[14px] font-bold text-white">{initials || '?'}</span>;
}

type SellerChoice = { supplierCompanyId: string; sellerUserId: string };

/** Mensajes: el chat con el vendedor si fue a uno solo; si no, la bandeja. */
function messagesHref(result: AdvisorDispatchRecord) {
  const chats = result.recipients.map((recipient) => recipient.conversationId).filter(Boolean);
  return chats.length === 1 ? `/dashboard/comprador/mensajes?c=${chats[0]}` : '/dashboard/comprador/mensajes';
}

function SuppliersCard({
  preselected,
  ranking,
  suppliers,
  busy,
  sent,
  onContact,
  onRequestQuotes,
  onLoadSellers,
}: {
  preselected?: string[];
  ranking: AdvisorRanking | null;
  suppliers: AdvisorSupplierRecord[];
  busy: boolean;
  sent: boolean;
  onContact: (supplier: { id: string; name: string; sellers: string[] }) => void;
  onRequestQuotes: (suppliers: AdvisorSupplierRecord[], sellers: SellerChoice[]) => void;
  onLoadSellers: (supplierIds: string[]) => Promise<AdvisorSupplierSellersRecord[] | null>;
}) {
  // Empresas con más de un vendedor: el cliente elige con quién hablar.
  const [sellerOptions, setSellerOptions] = useState<AdvisorSupplierSellersRecord[] | null>(null);
  const [pickedSellers, setPickedSellers] = useState<Record<string, string>>({});
  const [loadingSellers, setLoadingSellers] = useState(false);
  // Los que pidió por voz o texto ("a los seis y a X") vienen marcados; si no,
  // los 3 primeros, que es lo que suele pedir un comprador para comparar.
  const [selected, setSelected] = useState<string[]>(() =>
    preselected?.length ? preselected.slice(0, MAX_QUOTE_SUPPLIERS) : suppliers.slice(0, 3).map((supplier) => supplier.id),
  );
  const ready = Boolean(preselected?.length);
  const chosen = suppliers.filter((supplier) => selected.includes(supplier.id));
  const toggle = (id: string) => {
    setSellerOptions(null);
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : current.length >= MAX_QUOTE_SUPPLIERS ? current : [...current, id]));
  };

  const choices = (): SellerChoice[] =>
    Object.entries(pickedSellers).map(([supplierCompanyId, sellerUserId]) => ({ supplierCompanyId, sellerUserId }));

  async function submit() {
    if (sellerOptions) {
      onRequestQuotes(chosen, choices());
      return;
    }
    setLoadingSellers(true);
    const options = await onLoadSellers(chosen.map((supplier) => supplier.id));
    setLoadingSellers(false);
    if (!options) return;
    const defaults: Record<string, string> = {};
    for (const option of options) {
      const fallback = option.sellers.length === 1 ? option.sellers[0].userId : null;
      const value = option.defaultSellerUserId ?? fallback;
      if (value) defaults[option.supplierCompanyId] = value;
    }
    const withSeveral = options.filter((option) => option.sellers.length > 1);
    if (withSeveral.length === 0) {
      onRequestQuotes(
        chosen,
        Object.entries(defaults).map(([supplierCompanyId, sellerUserId]) => ({ supplierCompanyId, sellerUserId })),
      );
      return;
    }
    setPickedSellers(defaults);
    setSellerOptions(withSeveral);
  }

  const missingSeller = sellerOptions?.some((option) => !pickedSellers[option.supplierCompanyId]) ?? false;

  return (
    <div className="space-y-2.5">
      <ol className="space-y-2.5">
        {suppliers.map((supplier, index) => {
          const isChosen = selected.includes(supplier.id);
          const place = [supplier.city, supplier.province && supplier.province !== supplier.city ? supplier.province : null].filter(Boolean).join(', ');
          return (
            <li className={`rounded-2xl border bg-white p-4 transition ${isChosen && !sent ? 'border-[#1f5bff] ring-2 ring-[#1f5bff]/10' : 'border-slate-300'}`} key={supplier.id}>
              <div className="flex items-start gap-3">
                <span className="relative">
                  <SupplierLogo logoUrl={supplier.logoUrl} name={supplier.name} />
                  <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1f5bff] text-[11px] font-bold text-white">
                    {index + 1}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-[15px] font-bold text-slate-950">{supplier.name}</span>
                    {supplier.isVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <Icon className="h-3 w-3" name="check" />
                        Verificado
                      </span>
                    ) : null}
                    {supplier.featured ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800" title="Proveedor con plan de posicionamiento">
                        ★ Destacado
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[12.5px] text-slate-500">
                    {[place || null, supplier.distanceKm !== null ? `a ${supplier.distanceKm.toLocaleString('es-AR')} km` : null].filter(Boolean).join(' · ') ||
                      'Ubicación no informada'}
                  </span>
                </span>
              </div>
  
              <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
                {supplier.referencePrice ? (
                  <span className={`rounded-lg px-2.5 py-1 ${ranking === 'cheapest' ? 'bg-[#eef2ff] font-semibold text-[#1f5bff]' : 'bg-slate-100 text-slate-700'}`}>
                    Desde {formatPrice(supplier.referencePrice.unitPrice, supplier.referencePrice.currency)} / {supplier.referencePrice.unit}
                    {supplier.referencePrice.minQuantity ? ` (mín. ${supplier.referencePrice.minQuantity.toLocaleString('es-AR')})` : ''}
                  </span>
                ) : null}
                {supplier.rating ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 ${ranking === 'top_rated' ? 'bg-amber-50 font-semibold text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                    <Stars size={13} value={supplier.rating.average} />
                    {supplier.rating.average.toLocaleString('es-AR')} ({supplier.rating.count})
                  </span>
                ) : null}
                {supplier.distanceKm !== null && ranking === 'nearest' ? (
                  <span className="rounded-lg bg-[#eef2ff] px-2.5 py-1 font-semibold text-[#1f5bff]">a {supplier.distanceKm.toLocaleString('es-AR')} km</span>
                ) : null}
                {supplier.leadTimeDays ? <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">Entrega en ~{supplier.leadTimeDays} días</span> : null}
                {supplier.coverage && supplier.coverage.total > 1 ? (
                  <span
                    className={`rounded-lg px-2.5 py-1 ${supplier.coverage.covered === supplier.coverage.total ? 'bg-emerald-50 font-semibold text-emerald-700' : 'bg-slate-100 text-slate-700'}`}
                  >
                    Trabaja {supplier.coverage.covered === supplier.coverage.total ? 'todos los' : `${supplier.coverage.covered} de ${supplier.coverage.total}`} renglones
                  </span>
                ) : null}
              </div>
  
              {supplier.referencePrice ? (
                <p className="mt-1.5 text-[11.5px] text-slate-400">Precio de referencia publicado por el proveedor; el vendedor te confirma la cotización.</p>
              ) : null}
  
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-[13.5px] font-semibold transition ${isChosen ? 'border-[#1f5bff] bg-[#eef2ff] text-[#1f5bff]' : 'border-slate-300 text-slate-700 hover:border-[#1f5bff]'} ${sent ? 'pointer-events-none opacity-60' : ''}`}
                >
                  <input checked={isChosen} className="h-4 w-4 accent-[#1f5bff]" disabled={busy || sent} onChange={() => toggle(supplier.id)} type="checkbox" />
                  Pedirle cotización
                </label>
                <button className={`${secondaryButton} h-10 px-3.5 text-[13px]`} disabled={busy} onClick={() => onContact(supplier)} type="button">
                  <Icon className="h-4 w-4" name="chat" />
                  Escribirle
                </button>
                <Link className={`${secondaryButton} h-10 px-4 text-[13.5px]`} href={`/dashboard/comprador/proveedores/${supplier.slug}`}>
                  Ver ficha
                </Link>
                {supplier.sellers.length ? (
                  <span className="text-[12px] text-slate-500">Te atiende {supplier.sellers.slice(0, 2).join(' o ')}</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {!sent && sellerOptions ? (
        <div className="rounded-2xl border border-slate-300 bg-white p-4">
          <p className="text-[14px] font-semibold text-slate-900">¿Con qué vendedor querés hablar?</p>
          <p className="mt-0.5 text-[12.5px] text-slate-500">Estas empresas tienen más de un vendedor. El pedido le llega directo al que elijas.</p>
          <div className="mt-3 space-y-3">
            {sellerOptions.map((option) => (
              <fieldset key={option.supplierCompanyId}>
                <legend className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">{option.supplierName}</legend>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {option.sellers.map((seller) => {
                    const active = pickedSellers[option.supplierCompanyId] === seller.userId;
                    return (
                      <label
                        className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-[13.5px] font-semibold transition ${active ? 'border-[#1f5bff] bg-[#eef2ff] text-[#1f5bff]' : 'border-slate-300 text-slate-700 hover:border-[#1f5bff]'}`}
                        key={seller.userId}
                      >
                        <input
                          checked={active}
                          className="h-4 w-4 accent-[#1f5bff]"
                          disabled={busy}
                          name={`seller-${option.supplierCompanyId}`}
                          onChange={() => setPickedSellers((current) => ({ ...current, [option.supplierCompanyId]: seller.userId }))}
                          type="radio"
                        />
                        {seller.name}
                        {option.defaultSellerUserId === seller.userId ? <span className="text-[11.5px] font-normal text-slate-500">(ya te atiende)</span> : null}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
      ) : null}
      {!sent ? (
        <div className="sticky bottom-[150px] z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-300 bg-white p-3 shadow-[0_8px_30px_-12px_rgba(15,23,42,0.25)] lg:bottom-[96px]">
          <span className="min-w-0 flex-1 text-[13px] text-slate-600">
            {chosen.length
              ? missingSeller
                ? 'Elegí un vendedor en cada empresa.'
                : `Le mando el pedido en PDF por el chat a ${chosen.length === 1 ? chosen[0].name : `${chosen.length} proveedores`}; cada vendedor cotiza lo que trabaja.`
              : 'Marcá a quiénes querés pedirles cotización.'}
            {selected.length >= MAX_QUOTE_SUPPLIERS ? ` Máximo ${MAX_QUOTE_SUPPLIERS}.` : ''}
          </span>
          <button
            className={`${primaryButton} h-10 px-4 text-[13.5px]`}
            disabled={busy || loadingSellers || chosen.length === 0 || missingSeller}
            onClick={() => void submit()}
            type="button"
          >
            <Icon className="h-4 w-4" name="send" />
            {sellerOptions || ready ? 'Enviar' : 'Pedir cotización'}
            {chosen.length > 1 ? ` a ${chosen.length}` : ''}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SellersCard({
  choices,
  busy,
  sent,
  onSend,
  onOpenQuotes,
}: {
  choices: AdvisorBuyerSellerRecord[];
  busy: boolean;
  sent: boolean;
  onSend: (choice: AdvisorBuyerSellerRecord) => void;
  onOpenQuotes: () => void;
}) {
  const [picked, setPicked] = useState(0);
  if (choices.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-300 bg-white p-4">
        <p className="text-[14px] text-slate-700">
          Tus vendedores aparecen acá cuando ya te atendieron un pedido o te escribieron por ATAR. Mientras tanto, pedí cotizaciones: si tu vendedor es de una de
          esas empresas, le llega a él.
        </p>
        <button className={`${primaryButton} mt-3 h-10 px-4 text-[13.5px]`} disabled={busy} onClick={onOpenQuotes} type="button">
          <Icon className="h-4 w-4" name="tag" />
          Pedir cotizaciones
        </button>
      </div>
    );
  }
  const choice = choices[Math.min(picked, choices.length - 1)];
  return (
    <div className="rounded-2xl border border-slate-300 bg-white p-4">
      <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">Tus vendedores</p>
      <div className="mt-2 space-y-2" role="radiogroup">
        {choices.map((option, index) => (
          <label
            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${index === picked ? 'border-[#1f5bff] bg-[#f5f7ff]' : 'border-slate-200 hover:border-slate-300'}`}
            key={`${option.supplierCompanyId}:${option.sellerUserId}`}
          >
            <input checked={index === picked} className="h-4 w-4 accent-[#1f5bff]" disabled={busy || sent} name="seller" onChange={() => setPicked(index)} type="radio" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-semibold text-slate-900">{option.sellerName}</span>
              <span className="block truncate text-[12.5px] text-slate-500">
                {[option.supplierName, option.city].filter(Boolean).join(' · ')} · último contacto{' '}
                {new Date(option.lastContactAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}
              </span>
            </span>
          </label>
        ))}
      </div>
      {!sent ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className={`${primaryButton} h-10 px-4 text-[13.5px]`} disabled={busy} onClick={() => onSend(choice)} type="button">
            <Icon className="h-4 w-4" name="send" />
            Enviar pedido a {choice.sellerName.split(' ')[0]}
          </button>
          <button className={`${secondaryButton} h-10 px-3.5 text-[13px]`} disabled={busy} onClick={onOpenQuotes} type="button">
            Pedir cotizaciones a otros
          </button>
        </div>
      ) : null}
    </div>
  );
}

function DispatchedCard({ result }: { result: AdvisorDispatchRecord }) {
  const toSeller = result.mode === 'seller';
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[14.5px] font-semibold text-slate-900">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Icon className="h-3.5 w-3.5" name="check" />
          </span>
          {toSeller ? 'Pedido enviado' : 'Pedido de cotización enviado'}
        </p>
        <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-amber-800">
          {toSeller ? 'Esperando que el proveedor confirme' : 'Esperando cotizaciones'}
        </span>
      </div>
      <ul className="mt-2.5 space-y-1 text-[13.5px] text-slate-700">
        {result.recipients.map((recipient) => (
          <li key={recipient.supplierCompanyId}>
            <b className="font-semibold">{recipient.supplierName}</b>
            <span className="text-slate-500"> · {recipient.sellerName ? `te atiende ${recipient.sellerName}` : 'sin vendedor dado de alta'}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {toSeller ? null : (
          <Link className={`${primaryButton} h-10 px-4 text-[13.5px]`} href={`/dashboard/comprador/solicitudes/${result.requestId}/comparar`}>
            Comparar cotizaciones
          </Link>
        )}
        <Link className={`${toSeller ? primaryButton : secondaryButton} h-10 px-4 text-[13.5px]`} href={messagesHref(result)}>
          <Icon className="h-4 w-4" name="chat" />
          {result.recipients.length === 1 ? 'Ir al chat' : 'Ir a mensajes'}
        </Link>
        <Link className={`${secondaryButton} h-10 px-4 text-[13.5px]`} href={`/dashboard/comprador/solicitudes/${result.requestId}`}>
          Ver el pedido
        </Link>
      </div>
    </div>
  );
}

function LocationCard({ busy, onPick }: { busy: boolean; onPick: (locality: LocalityRecord, remember: boolean) => void }) {
  const [remember, setRemember] = useState(true);
  return (
    <div className="rounded-2xl border border-slate-300 bg-white p-4">
      <p className="text-[14px] font-semibold text-slate-900">¿Dónde estás o dónde recibís?</p>
      <div className="mt-2.5">
        <LocationPicker autoFocus disabled={busy} onSelect={(locality) => onPick(locality, remember)} />
      </div>
      <label className="mt-2.5 flex items-center gap-2 text-[12.5px] text-slate-600">
        <input checked={remember} className="h-4 w-4 accent-[#1f5bff]" onChange={(event) => setRemember(event.target.checked)} type="checkbox" />
        Guardarla como la ubicación de mi empresa
      </label>
    </div>
  );
}

function ContactCard({
  contact,
  busy,
  sentConversationId,
  onSend,
  onOpenChat,
}: {
  contact: AdvisorContactRecord;
  busy: boolean;
  sentConversationId?: string;
  onSend: (contact: AdvisorContactRecord, body: string) => void;
  onOpenChat: (conversationId: string) => void;
}) {
  const [body, setBody] = useState(contact.message);
  const sent = Boolean(sentConversationId);
  return (
    <div className={`rounded-2xl border p-4 ${sent ? 'border-emerald-200 bg-emerald-50/60' : 'border-[#1f5bff]/40 bg-white'}`}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">{sent ? 'Mensaje enviado' : 'Mensaje para el vendedor'}</p>
      <p className="mt-0.5 text-[14.5px] font-semibold text-slate-900">
        {contact.supplierName}
        {contact.sellers.length ? <span className="font-normal text-slate-500"> · {contact.sellers.slice(0, 2).join(', ')}</span> : null}
      </p>
      {sent ? (
        <p className="mt-2 whitespace-pre-line text-[14px] text-slate-700">{contact.message}</p>
      ) : (
        <textarea
          className="mt-2 min-h-[120px] w-full rounded-xl border border-slate-300 p-3 text-[14px] text-slate-800 outline-none focus:border-[#1f5bff] focus:ring-4 focus:ring-[#1f5bff]/10"
          disabled={busy}
          maxLength={4000}
          onChange={(event) => setBody(event.target.value)}
          value={body}
        />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {sent ? (
          <button className={primaryButton} onClick={() => onOpenChat(sentConversationId!)} type="button">
            <Icon className="h-4 w-4" name="chat" />
            Ir al chat
          </button>
        ) : (
          <button className={primaryButton} disabled={busy || !body.trim()} onClick={() => onSend(contact, body)} type="button">
            <Icon className="h-4 w-4" name="send" />
            Enviar al vendedor
          </button>
        )}
      </div>
    </div>
  );
}
