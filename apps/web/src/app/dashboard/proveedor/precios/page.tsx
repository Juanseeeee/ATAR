'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import LocationPicker, { localityLabel } from '@/components/location/location-picker';
import { LoadingState } from '@/components/ui/spinner';
import {
  atarApi,
  type CompanyLocationRecord,
  type LocalityRecord,
  type ReferencePricePayload,
  type ReferencePriceRecord,
  type RequestCatalogCategoryRecord,
} from '@/lib/atar-api';
import { isCategoryHidden } from '@/lib/hidden-categories';
import { FALLBACK_REQUEST_CATEGORIES } from '@/lib/request-catalog-fallback';
import { getCategoryUnits, getDefaultUnit } from '@/lib/request-units';

const card = 'rounded-[18px] border border-slate-300 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.07)]';
const inputClass =
  'h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[14px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#3b5bdb] focus:ring-2 focus:ring-[#3b5bdb]/15 disabled:opacity-60';
const labelClass = 'mb-1.5 block text-[13px] font-semibold text-slate-700';

type Currency = 'ARS' | 'USD';
type SortKey = 'category' | 'price-asc' | 'price-desc' | 'recent';

type PriceForm = {
  category: string;
  productName: string;
  unitPrice: string;
  currency: Currency;
  unit: string;
  minQuantity: string;
  notes: string;
};

function emptyForm(category = ''): PriceForm {
  return {
    category,
    productName: '',
    unitPrice: '',
    currency: 'ARS',
    unit: getDefaultUnit(category),
    minQuantity: '',
    notes: '',
  };
}

function formFromRecord(record: ReferencePriceRecord): PriceForm {
  return {
    category: record.category,
    productName: record.productName,
    unitPrice: String(record.unitPrice).replace('.', ','),
    currency: record.currency,
    unit: record.unit,
    minQuantity: record.minQuantity ? String(record.minQuantity) : '',
    notes: record.notes ?? '',
  };
}

function formatPrice(value: number, currency: Currency) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Acepta "1500", "1.500", "1500,50" y "1.500,50". Un número con puntos cada
 * tres cifras y sin coma se toma como separador de miles (es-AR).
 */
function parsePrice(raw: string) {
  const value = raw.trim().replace(/\s|\$/g, '');
  if (!value) return Number.NaN;
  if (value.includes(',')) return Number(value.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(value)) return Number(value.replace(/\./g, ''));
  return Number(value);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function Icon({ name, className = 'h-5 w-5' }: { name: 'pin' | 'tag' | 'plus' | 'edit' | 'trash' | 'check' | 'alert'; className?: string }) {
  const p = { stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const paths = {
    pin: (
      <>
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21z" {...p} />
        <circle cx="12" cy="9.5" r="2.5" {...p} />
      </>
    ),
    tag: (
      <>
        <path d="M20.59 13.41L12 22l-9-9V4h9l8.59 8.59a2 2 0 010 2.82z" {...p} />
        <path d="M7 7h.01" {...p} strokeWidth={3} />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" {...p} />,
    edit: (
      <>
        <path d="M12 20h9" {...p} />
        <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" {...p} />
      </>
    ),
    trash: <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" {...p} />,
    check: <path d="M20 6L9 17l-5-5" {...p} />,
    alert: (
      <>
        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" {...p} />
        <path d="M12 9v4M12 17h.01" {...p} />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

/* Ubicación ----------------------------------------------------------------- */

function LocationSection({ token }: { token: string | null }) {
  const [location, setLocation] = useState<CompanyLocationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getCompanyLocation('supplier', token)
      .then((result) => {
        if (!cancelled) setLocation(result);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError, 'No pudimos cargar la ubicación de tu empresa.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSelect(locality: LocalityRecord) {
    if (!token) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await atarApi.setCompanyLocation('supplier', locality.id, token);
      setLocation(saved);
      setMessage(`Listo: tu empresa figura en ${localityLabel(locality)}.`);
    } catch (saveError) {
      setError(errorMessage(saveError, 'No pudimos guardar la ubicación. Probá de nuevo.'));
    } finally {
      setSaving(false);
    }
  }

  const hasLocation = Boolean(location?.city || location?.localityId);
  const place = [location?.city, location?.province].filter(Boolean).join(', ');

  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
          <Icon name="pin" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-slate-900 sm:text-[18px]">Tu ubicación</h2>
          <p className="mt-0.5 text-[13px] text-slate-500 sm:text-[14px]">
            Con la localidad de tu planta o depósito, el asistente te muestra a los compradores que te tienen cerca.
          </p>
        </div>
      </div>

      <div className="mt-4">
        {loading && token ? (
          <div className="py-4">
            <LoadingState label="Cargando ubicación..." />
          </div>
        ) : hasLocation ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-[14px] text-emerald-800">
            <Icon className="h-4 w-4 shrink-0" name="check" />
            <span>
              Tu empresa figura en <span className="font-semibold">{place || 'la localidad elegida'}</span>.
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[14px] text-amber-800">
            <Icon className="mt-0.5 h-4 w-4 shrink-0" name="alert" />
            <span>
              Todavía no cargaste tu ubicación. Sin ella, tu empresa no aparece cuando un comprador busca los proveedores
              <span className="font-semibold"> más cercanos</span>.
            </span>
          </div>
        )}
      </div>

      <div className="mt-4">
        <p className={labelClass}>{hasLocation ? 'Cambiar localidad' : 'Buscá tu localidad'}</p>
        <div>
          <LocationPicker disabled={!token || saving} onSelect={(locality) => void handleSelect(locality)} />
        </div>
        {saving ? <p className="mt-2 text-[13px] text-slate-500">Guardando...</p> : null}
        {message ? <p className="mt-2 text-[13px] font-medium text-emerald-700">{message}</p> : null}
        {error ? <p className="mt-2 text-[13px] font-medium text-rose-600">{error}</p> : null}
      </div>
    </section>
  );
}

/* Precios de referencia ----------------------------------------------------- */

function PriceFormPanel({
  categories,
  initial,
  editing,
  saving,
  error,
  onCancel,
  onSubmit,
}: {
  categories: string[];
  initial: PriceForm;
  editing: boolean;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (payload: ReferencePricePayload) => void;
}) {
  const [form, setForm] = useState<PriceForm>(initial);
  const [localError, setLocalError] = useState<string | null>(null);
  const panelRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const options = form.category && !categories.includes(form.category) ? [form.category, ...categories] : categories;
  const unitSuggestions = getCategoryUnits(form.category || null);

  function set<K extends keyof PriceForm>(key: K, value: PriceForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const productName = form.productName.trim();
    const unitPrice = parsePrice(form.unitPrice);
    const minQuantityRaw = form.minQuantity.trim();
    const minQuantity = minQuantityRaw ? Number(minQuantityRaw) : null;

    if (!form.category) return setLocalError('Elegí el rubro.');
    if (productName.length < 2) return setLocalError('Escribí el producto (al menos 2 letras).');
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return setLocalError('El precio tiene que ser un número mayor a 0.');
    if (minQuantity !== null && (!Number.isInteger(minQuantity) || minQuantity <= 0)) {
      return setLocalError('La cantidad mínima tiene que ser un número entero mayor a 0.');
    }

    setLocalError(null);
    onSubmit({
      category: form.category,
      productName,
      unitPrice,
      currency: form.currency,
      unit: form.unit.trim() || getDefaultUnit(form.category),
      minQuantity,
      notes: form.notes.trim() || null,
    });
  }

  const shownError = localError ?? error;

  return (
    <form className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5" noValidate onSubmit={handleSubmit} ref={panelRef}>
      <p className="text-[15px] font-bold text-slate-900">{editing ? 'Editar precio' : 'Nuevo precio de referencia'}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="price-category">Rubro</label>
          <select
            className={inputClass}
            id="price-category"
            onChange={(event) => set('category', event.target.value)}
            value={form.category}
          >
            <option value="">Elegí un rubro</option>
            {options.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="price-product">Producto</label>
          <input
            className={inputClass}
            id="price-product"
            maxLength={160}
            onChange={(event) => set('productName', event.target.value)}
            placeholder="Ej.: Bolsa para papa 20 kg"
            type="text"
            value={form.productName}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="price-amount">Precio unitario (desde)</label>
          <div className="flex gap-2">
            <input
              className={inputClass}
              id="price-amount"
              inputMode="decimal"
              onChange={(event) => set('unitPrice', event.target.value)}
              placeholder="Ej.: 350"
              type="text"
              value={form.unitPrice}
            />
            <select
              aria-label="Moneda"
              className={`${inputClass} w-24 shrink-0`}
              onChange={(event) => set('currency', event.target.value as Currency)}
              value={form.currency}
            >
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="price-unit">Unidad</label>
          <input
            className={inputClass}
            id="price-unit"
            list="price-unit-options"
            maxLength={40}
            onChange={(event) => set('unit', event.target.value)}
            placeholder="unidades"
            type="text"
            value={form.unit}
          />
          <datalist id="price-unit-options">
            {unitSuggestions.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
        </div>
        <div>
          <label className={labelClass} htmlFor="price-min">
            Cantidad mínima <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            className={inputClass}
            id="price-min"
            inputMode="numeric"
            min={1}
            onChange={(event) => set('minQuantity', event.target.value.replace(/[^\d]/g, ''))}
            placeholder="Ej.: 1000"
            type="text"
            value={form.minQuantity}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="price-notes">
            Notas <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            className={inputClass}
            id="price-notes"
            maxLength={300}
            onChange={(event) => set('notes', event.target.value)}
            placeholder="Ej.: más IVA, puesto en planta"
            type="text"
            value={form.notes}
          />
        </div>
      </div>

      {shownError ? <p className="mt-3 text-[13px] font-medium text-rose-600">{shownError}</p> : null}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          className="h-11 rounded-xl border border-slate-300 bg-white px-5 text-[14px] font-semibold text-slate-700 transition hover:bg-slate-50"
          disabled={saving}
          onClick={onCancel}
          type="button"
        >
          Cancelar
        </button>
        <button
          className="h-11 rounded-xl bg-indigo-600 px-5 text-[14px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          disabled={saving}
          type="submit"
        >
          {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Agregar precio'}
        </button>
      </div>
    </form>
  );
}

function ReferencePricesSection({ token }: { token: string | null }) {
  const [prices, setPrices] = useState<ReferencePriceRecord[]>([]);
  const [catalog, setCatalog] = useState<RequestCatalogCategoryRecord[]>(FALLBACK_REQUEST_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // null = sin formulario; 'new' = alta; otro valor = id del precio en edición.
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState<SortKey>('category');

  useEffect(() => {
    let cancelled = false;
    atarApi
      .getRequestCategories()
      .then((list) => {
        if (!cancelled && list.length > 0) setCatalog(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .listReferencePrices(token)
      .then((result) => {
        if (!cancelled) setPrices(result);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError, 'No pudimos cargar tus precios de referencia.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const categories = useMemo(
    () => catalog.map((category) => category.label).filter((label) => !isCategoryHidden(label)),
    [catalog],
  );

  const usedCategories = useMemo(
    () => Array.from(new Set(prices.map((price) => price.category))).sort((a, b) => a.localeCompare(b, 'es')),
    [prices],
  );

  const activeFilter = filter !== 'all' && usedCategories.includes(filter) ? filter : 'all';

  const groups = useMemo(() => {
    const visible = prices.filter((price) => activeFilter === 'all' || price.category === activeFilter);
    const byProduct = (a: ReferencePriceRecord, b: ReferencePriceRecord) => a.productName.localeCompare(b.productName, 'es');
    const sorted = [...visible].sort((a, b) => {
      if (sort === 'price-asc') return a.unitPrice - b.unitPrice || byProduct(a, b);
      if (sort === 'price-desc') return b.unitPrice - a.unitPrice || byProduct(a, b);
      if (sort === 'recent') return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      return byProduct(a, b);
    });
    if (sort !== 'category') return [{ category: null as string | null, items: sorted }];
    const map = new Map<string, ReferencePriceRecord[]>();
    for (const price of sorted) {
      map.set(price.category, [...(map.get(price.category) ?? []), price]);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([category, items]) => ({ category: category as string | null, items }));
  }, [prices, activeFilter, sort]);

  const editingRecord = editing && editing !== 'new' ? prices.find((price) => price.id === editing) ?? null : null;

  function openForm(id: string) {
    setEditing(id);
    setFormError(null);
    setMessage(null);
    setConfirmDelete(null);
  }

  async function handleSubmit(payload: ReferencePricePayload) {
    if (!token) return;
    setSaving(true);
    setFormError(null);
    try {
      if (editingRecord) {
        const updated = await atarApi.updateReferencePrice(editingRecord.id, payload, token);
        setPrices((current) => current.map((price) => (price.id === updated.id ? updated : price)));
        setMessage('Precio actualizado.');
      } else {
        const created = await atarApi.createReferencePrice(payload, token);
        setPrices((current) => [created, ...current]);
        setMessage('Precio agregado.');
      }
      setEditing(null);
    } catch (saveError) {
      setFormError(errorMessage(saveError, 'No pudimos guardar el precio. Probá de nuevo.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!token) return;
    setDeleting(id);
    setError(null);
    setMessage(null);
    try {
      await atarApi.deleteReferencePrice(id, token);
      setPrices((current) => current.filter((price) => price.id !== id));
      setMessage('Precio eliminado.');
      if (editing === id) setEditing(null);
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'No pudimos borrar el precio. Probá de nuevo.'));
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  }

  function renderActions(price: ReferencePriceRecord) {
    if (confirmDelete === price.id) {
      return (
        <span className="flex items-center justify-end gap-2 text-[13px]">
          <span className="text-slate-600">¿Borrarlo?</span>
          <button
            className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
            disabled={deleting === price.id}
            onClick={() => void handleDelete(price.id)}
            type="button"
          >
            {deleting === price.id ? 'Borrando...' : 'Sí, borrar'}
          </button>
          <button
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-50"
            onClick={() => setConfirmDelete(null)}
            type="button"
          >
            No
          </button>
        </span>
      );
    }
    return (
      <span className="flex items-center justify-end gap-1">
        <button
          aria-label={`Editar ${price.productName}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600"
          onClick={() => openForm(price.id)}
          title="Editar"
          type="button"
        >
          <Icon className="h-4 w-4" name="edit" />
        </button>
        <button
          aria-label={`Borrar ${price.productName}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
          onClick={() => {
            setConfirmDelete(price.id);
            setMessage(null);
          }}
          title="Borrar"
          type="button"
        >
          <Icon className="h-4 w-4" name="trash" />
        </button>
      </span>
    );
  }

  const formPanel = editing ? (
    <PriceFormPanel
      categories={categories}
      editing={Boolean(editingRecord)}
      error={formError}
      initial={editingRecord ? formFromRecord(editingRecord) : emptyForm(activeFilter === 'all' ? '' : activeFilter)}
      key={editing}
      onCancel={() => setEditing(null)}
      onSubmit={(payload) => void handleSubmit(payload)}
      saving={saving}
    />
  ) : null;

  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <Icon name="tag" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-slate-900 sm:text-[18px]">Precios de referencia</h2>
            <p className="mt-0.5 max-w-2xl text-[13px] text-slate-500 sm:text-[14px]">
              Cargá tus precios «desde» por producto. Con ellos, el asistente te puede mostrar entre los{' '}
              <span className="font-semibold text-slate-700">mejores precios</span> cuando un comprador busca. Son una
              referencia, no una cotización: el precio final lo pasás vos al cotizar.
            </p>
          </div>
        </div>
        {editing !== 'new' ? (
          <button
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-[14px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            disabled={!token}
            onClick={() => openForm('new')}
            type="button"
          >
            <Icon className="h-4 w-4" name="plus" />
            Agregar precio
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-100 px-4 py-3 text-sm text-rose-700">{error}</div>
      ) : null}
      {message ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[13px] font-medium text-emerald-700">
          <Icon className="h-4 w-4" name="check" />
          {message}
        </div>
      ) : null}

      {editing === 'new' ? <div className="mt-4">{formPanel}</div> : null}

      {prices.length > 0 ? (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            aria-label="Filtrar por rubro"
            className={`${inputClass} sm:w-60`}
            onChange={(event) => setFilter(event.target.value)}
            value={activeFilter}
          >
            <option value="all">Todos los rubros</option>
            {usedCategories.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Ordenar"
            className={`${inputClass} sm:w-56`}
            onChange={(event) => setSort(event.target.value as SortKey)}
            value={sort}
          >
            <option value="category">Agrupar por rubro</option>
            <option value="price-asc">Precio: menor a mayor</option>
            <option value="price-desc">Precio: mayor a menor</option>
            <option value="recent">Últimos actualizados</option>
          </select>
          <span className="text-[13px] text-slate-500 sm:ml-auto">
            {prices.length} {prices.length === 1 ? 'precio cargado' : 'precios cargados'}
          </span>
        </div>
      ) : null}

      <div className="mt-4">
        {loading && token ? (
          <div className="py-8">
            <LoadingState label="Cargando precios..." />
          </div>
        ) : prices.length === 0 ? (
          editing === 'new' ? null : (
            <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center">
              <p className="text-[15px] font-semibold text-slate-800">Todavía no cargaste precios</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-slate-500">
                Empezá por tus productos más pedidos. Con un precio «desde» por producto alcanza para que el asistente te tenga en
                cuenta.
              </p>
              <button
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-[14px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                disabled={!token}
                onClick={() => openForm('new')}
                type="button"
              >
                <Icon className="h-4 w-4" name="plus" />
                Cargar el primero
              </button>
            </div>
          )
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <div key={group.category ?? 'all'}>
                {group.category ? (
                  <p className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                    {group.category}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] tracking-normal text-slate-500">{group.items.length}</span>
                  </p>
                ) : null}

                {/* Desktop: tabla */}
                <div className="hidden overflow-hidden rounded-xl border border-slate-200 md:block">
                  <table className="w-full text-left text-[14px]">
                    <thead className="bg-slate-50 text-[12px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Producto</th>
                        {group.category ? null : <th className="px-4 py-2.5">Rubro</th>}
                        <th className="px-4 py-2.5">Precio desde</th>
                        <th className="px-4 py-2.5">Mínimo</th>
                        <th className="px-4 py-2.5">Notas</th>
                        <th className="w-px px-4 py-2.5" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {group.items.map((price) =>
                        editing === price.id ? (
                          <tr key={price.id}>
                            <td className="p-3" colSpan={group.category ? 5 : 6}>
                              {formPanel}
                            </td>
                          </tr>
                        ) : (
                          <tr className="align-middle" key={price.id}>
                            <td className="px-4 py-3 font-semibold text-slate-900">{price.productName}</td>
                            {group.category ? null : <td className="px-4 py-3 text-slate-600">{price.category}</td>}
                            <td className="whitespace-nowrap px-4 py-3">
                              <span className="font-semibold text-slate-900">{formatPrice(price.unitPrice, price.currency)}</span>
                              <span className="text-slate-500"> / {price.unit}</span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                              {price.minQuantity ? `${price.minQuantity.toLocaleString('es-AR')} ${price.unit}` : '—'}
                            </td>
                            <td className="max-w-[260px] truncate px-4 py-3 text-slate-500" title={price.notes ?? undefined}>
                              {price.notes || '—'}
                            </td>
                            <td className="px-2 py-2">{renderActions(price)}</td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile: tarjetas */}
                <div className="space-y-2 md:hidden">
                  {group.items.map((price) =>
                    editing === price.id ? (
                      <div key={price.id}>{formPanel}</div>
                    ) : (
                      <article className="rounded-xl border border-slate-200 p-3.5" key={price.id}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[14px] font-semibold text-slate-900">{price.productName}</p>
                            {group.category ? null : <p className="text-[12px] text-slate-500">{price.category}</p>}
                          </div>
                          <p className="shrink-0 text-right text-[14px] font-bold text-slate-900">
                            {formatPrice(price.unitPrice, price.currency)}
                            <span className="block text-[11px] font-medium text-slate-500">por {price.unit}</span>
                          </p>
                        </div>
                        {price.minQuantity || price.notes ? (
                          <p className="mt-1.5 text-[12px] text-slate-500">
                            {price.minQuantity ? `Mínimo ${price.minQuantity.toLocaleString('es-AR')} ${price.unit}` : null}
                            {price.minQuantity && price.notes ? ' · ' : null}
                            {price.notes}
                          </p>
                        ) : null}
                        <div className="mt-2 border-t border-slate-100 pt-1.5">{renderActions(price)}</div>
                      </article>
                    ),
                  )}
                </div>
              </div>
            ))}
            {groups.every((group) => group.items.length === 0) ? (
              <p className="py-6 text-center text-[13px] text-slate-500">No hay precios en este rubro.</p>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Lo que el asesor de ATAR usa para recomendar a la empresa: dónde está
 * (proveedores más cercanos) y sus precios «desde» (mejores precios).
 */
export default function SupplierPricesPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;

  return (
    <SupplierDashboardShell searchPlaceholder="Buscar clientes u operaciones..." session={session}>
      <div>
        <p className="hidden text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500 sm:block">Tu empresa</p>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:mt-1 sm:text-[36px]">Precios y zona</h1>
        <p className="mt-1 text-[13px] text-slate-500 sm:mt-0.5 sm:text-[15px]">
          Lo que usa el asistente para recomendarte: dónde estás y desde qué precio vendés.
        </p>
      </div>

      <div className="mt-4 space-y-4 pb-4 sm:mt-5 sm:space-y-5">
        <LocationSection token={token} />
        <ReferencePricesSection token={token} />
      </div>
    </SupplierDashboardShell>
  );
}
