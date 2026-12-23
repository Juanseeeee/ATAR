'use client';

import { useEffect, useState } from 'react';
import { atarApi, type CompanyDocumentDataRecord } from '@/lib/atar-api';
import { formatCuit, isValidCuit } from '@/lib/cuit';

// Sin teléfono, mail ni web: el contacto entre empresas va por ATAR.
type Field = 'legalName' | 'taxId' | 'taxCondition' | 'address';
type FormState = Record<Field, string>;

const EMPTY: FormState = {
  legalName: '',
  taxId: '',
  taxCondition: '',
  address: '',
};

const TAX_CONDITIONS = ['Responsable Inscripto', 'Monotributo', 'Exento', 'Consumidor Final'];

function toForm(record: CompanyDocumentDataRecord): FormState {
  return {
    legalName: record.legalName ?? '',
    taxId: record.taxId ?? '',
    taxCondition: record.taxCondition ?? '',
    address: record.address ?? '',
  };
}

/**
 * Datos fiscales y dirección de la empresa que salen impresos en sus PDF
 * (solicitudes de pedido y órdenes de compra del lado comprador).
 */
export function CompanyDocumentDataForm({
  side,
  token,
}: {
  side: 'buyer' | 'supplier';
  token: string | null;
}) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saved, setSaved] = useState<FormState>(EMPTY);
  const [companyName, setCompanyName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // Verificación con ARCA: fecha en que se confirmó y si la consulta está disponible.
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [arcaReady, setArcaReady] = useState(false);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getDocumentData(side, token)
      .then((record) => {
        if (cancelled) return;
        const next = toForm(record);
        setForm(next);
        setSaved(next);
        setCompanyName(record.name);
        setVerifiedAt(record.taxVerifiedAt ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [side, token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getArcaStatus(token)
      .then((value) => {
        if (!cancelled) setArcaReady(value.configured);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const cuitTyped = form.taxId.trim();
  const cuitInvalid = cuitTyped.length > 0 && !isValidCuit(cuitTyped);
  const changedCuit = cuitTyped.replace(/\D/g, '') !== saved.taxId.replace(/\D/g, '');

  /** Consulta ARCA y completa razón social, IVA y domicilio (queda guardado). */
  async function handleVerify() {
    if (!token || !isValidCuit(cuitTyped)) return;
    try {
      setVerifying(true);
      setNotice(null);
      const { company, person } = await atarApi.verifyCompanyTax(side, cuitTyped, token);
      const next = toForm(company);
      setForm(next);
      setSaved(next);
      setVerifiedAt(company.taxVerifiedAt ?? new Date().toISOString());
      setNotice({
        tone: 'ok',
        text: `ARCA confirmó: ${person.legalName}, ${person.taxCondition}${person.status && person.status !== 'ACTIVO' ? ` (estado ${person.status.toLowerCase()})` : ''}. Completamos los datos.`,
      });
    } catch (verifyError) {
      setNotice({ tone: 'error', text: verifyError instanceof Error ? verifyError.message : 'No se pudo consultar ARCA.' });
    } finally {
      setVerifying(false);
    }
  }

  function set(field: Field, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setNotice(null);
  }

  async function handleSave() {
    if (!token || !dirty) return;
    try {
      setSaving(true);
      setNotice(null);
      const payload = Object.fromEntries(
        (Object.keys(form) as Field[]).map((field) => [field, form[field].trim()]),
      ) as FormState;
      const record = await atarApi.updateDocumentData(side, payload, token);
      const next = toForm(record);
      setForm(next);
      setSaved(next);
      setVerifiedAt(record.taxVerifiedAt ?? null);
      setNotice({ tone: 'ok', text: 'Listo: estos datos ya salen en tus documentos PDF.' });
    } catch (saveError) {
      setNotice({
        tone: 'error',
        text: saveError instanceof Error ? saveError.message : 'No se pudieron guardar los datos.',
      });
    } finally {
      setSaving(false);
    }
  }

  const input =
    'h-11 w-full rounded-[10px] border border-slate-300 bg-white px-3 text-[14px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-400';
  const label = 'mb-1.5 block text-[13px] font-medium text-slate-700';

  if (loading) {
    return <p className="mt-3 text-[13px] text-slate-500">Cargando datos…</p>;
  }

  return (
    <div className="mt-3">
      <p className="text-[13px] leading-5 text-slate-500">
        Salen en el encabezado de tus solicitudes de pedido y órdenes de compra en PDF.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className={label}>Razón social</span>
          <input className={input} onChange={(event) => set('legalName', event.target.value)} placeholder={companyName} value={form.legalName} />
        </label>
        <div>
          <span className={`${label} flex items-center justify-between gap-2`}>
            CUIT
            {verifiedAt && !changedCuit ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11.5px] font-semibold text-emerald-700">✓ Verificado con ARCA</span>
            ) : null}
          </span>
          <div className="flex gap-2">
            <input
              className={`${input} ${cuitInvalid ? 'border-rose-400' : ''}`}
              inputMode="numeric"
              onBlur={() => (isValidCuit(form.taxId) ? set('taxId', formatCuit(form.taxId)) : undefined)}
              onChange={(event) => set('taxId', event.target.value)}
              placeholder="30-12345678-9"
              value={form.taxId}
            />
            {arcaReady ? (
              <button
                className="h-11 shrink-0 rounded-[10px] border-2 border-indigo-300 bg-white px-3 text-[13px] font-semibold text-indigo-700 transition hover:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!isValidCuit(cuitTyped) || verifying}
                onClick={() => void handleVerify()}
                type="button"
              >
                {verifying ? 'Consultando…' : 'Verificar con ARCA'}
              </button>
            ) : null}
          </div>
          {cuitInvalid ? <span className="mt-1 block text-[12px] text-rose-600">El CUIT no es válido: revisá los 11 números.</span> : null}
          {arcaReady && !cuitInvalid && (!verifiedAt || changedCuit) ? (
            <span className="mt-1 block text-[12px] text-slate-500">Al verificarlo, completamos razón social, IVA y domicilio con los datos de ARCA.</span>
          ) : null}
        </div>
        <label>
          <span className={label}>Condición frente al IVA</span>
          <select className={input} onChange={(event) => set('taxCondition', event.target.value)} value={form.taxCondition}>
            <option value="">Sin especificar</option>
            {TAX_CONDITIONS.map((condition) => (
              <option key={condition} value={condition}>
                {condition}
              </option>
            ))}
            {form.taxCondition && !TAX_CONDITIONS.includes(form.taxCondition) ? (
              <option value={form.taxCondition}>{form.taxCondition}</option>
            ) : null}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className={label}>Dirección</span>
          <input className={input} onChange={(event) => set('address', event.target.value)} placeholder="Calle 123, Ciudad" value={form.address} />
        </label>
      </div>
      {notice ? (
        <p className={`mt-3 rounded-lg px-3 py-2 text-[13px] ${notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
          {notice.text}
        </p>
      ) : null}
      <button
        className="mt-3 inline-flex h-10 items-center justify-center rounded-[10px] bg-indigo-600 px-4 text-[13px] font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!dirty || saving || cuitInvalid}
        onClick={() => void handleSave()}
        type="button"
      >
        {saving ? 'Guardando…' : 'Guardar datos'}
      </button>
    </div>
  );
}
