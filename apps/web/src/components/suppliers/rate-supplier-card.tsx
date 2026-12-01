'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import Stars from '@/components/ui/stars';
import { atarApi, type SupplierRatingForBuyerRecord } from '@/lib/atar-api';

const SCORE_LABELS = ['', 'Malo', 'Regular', 'Bueno', 'Muy bueno', 'Excelente'];

/**
 * Calificación de un proveedor vista por el comprador: el promedio de todos
 * los compradores y, si ya habló con un vendedor de esa empresa, su propia
 * calificación (1 a 5 estrellas y un comentario opcional), editable.
 */
type RateSupplierCardProps = {
  supplierCompanyId: string;
  supplierName: string;
  /** Versión chica (costado del chat, ventanas emergentes): sin borde propio. */
  compact?: boolean;
};

export default function RateSupplierCard(props: RateSupplierCardProps) {
  // Al cambiar de proveedor (otro chat) el estado arranca de cero.
  return <RateSupplierCardContent key={props.supplierCompanyId} {...props} />;
}

function RateSupplierCardContent({ supplierCompanyId, supplierName, compact = false }: RateSupplierCardProps) {
  const { session } = useAuth();
  const token = session?.accessToken ?? null;
  const [rating, setRating] = useState<SupplierRatingForBuyerRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!token || !supplierCompanyId) {
      return;
    }
    let cancelled = false;
    atarApi
      .getSupplierRating(supplierCompanyId, token)
      .then((result) => {
        if (cancelled) return;
        setRating(result);
        setScore(result.mine?.score ?? 0);
        setComment(result.mine?.comment ?? '');
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supplierCompanyId, token]);

  async function handleSave() {
    if (!token || score < 1) return;
    try {
      setSaving(true);
      setError(null);
      const result = await atarApi.rateSupplier(
        supplierCompanyId,
        { score, comment: comment.trim() || null },
        token,
      );
      setRating(result);
      setEditing(false);
      setSaved(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar tu calificación.');
    } finally {
      setSaving(false);
    }
  }

  // Sin sesión o si la API falla, la tarjeta no ocupa lugar: no es crítica.
  if (!token || failed) {
    return null;
  }

  const wrapper = compact
    ? 'text-left'
    : 'rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_2px_6px_rgba(15,23,42,0.04)]';
  const title = compact ? 'text-[11px] font-bold uppercase tracking-wide text-slate-400' : 'text-[15px] font-bold text-slate-950';

  if (loading || !rating) {
    return (
      <div className={wrapper}>
        <p className={title}>Calificación</p>
        <div className="mt-2 h-4 w-32 animate-pulse rounded bg-slate-100" />
      </div>
    );
  }

  const mine = rating.mine;
  const showForm = rating.canRate && (editing || !mine);

  return (
    <div className={wrapper}>
      <p className={title}>Calificación</p>

      <div className="mt-1.5 flex items-center gap-2">
        {rating.average !== null && rating.count > 0 ? (
          <>
            <Stars size={compact ? 16 : 18} value={rating.average} />
            <span className="text-[13px] font-bold text-slate-900">{rating.average.toFixed(1)}</span>
            <span className="text-[12px] text-slate-500">
              ({rating.count} {rating.count === 1 ? 'calificación' : 'calificaciones'})
            </span>
          </>
        ) : (
          <span className="text-[13px] text-slate-500">Sin calificaciones todavía</span>
        )}
      </div>

      {!rating.canRate ? (
        <p className="mt-2 text-[12.5px] leading-5 text-slate-500">
          Podés calificar a este proveedor después de hablar con un vendedor.
        </p>
      ) : showForm ? (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="text-[13px] font-semibold text-slate-900">
            {mine ? 'Editá tu calificación' : `¿Cómo fue tu experiencia con ${supplierName}?`}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Stars
              label="Elegí de 1 a 5 estrellas"
              onChange={(value) => {
                setScore(value);
                setSaved(false);
              }}
              size={compact ? 24 : 26}
              value={score}
            />
            {score > 0 ? <span className="text-[12.5px] font-medium text-slate-600">{SCORE_LABELS[score]}</span> : null}
          </div>
          <textarea
            className="mt-2.5 min-h-[72px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] outline-none transition focus:border-indigo-500"
            maxLength={1000}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Contá cómo te atendieron (opcional)"
            value={comment}
          />
          {error ? <p className="mt-1.5 text-[12px] text-rose-600">{error}</p> : null}
          <div className="mt-2 flex items-center gap-2">
            <button
              className="inline-flex h-9 items-center justify-center rounded-xl bg-indigo-600 px-4 text-[13px] font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              disabled={saving || score < 1}
              onClick={() => void handleSave()}
              type="button"
            >
              {saving ? 'Guardando...' : 'Guardar calificación'}
            </button>
            {mine ? (
              <button
                className="inline-flex h-9 items-center justify-center rounded-xl px-3 text-[13px] font-semibold text-slate-600 hover:bg-slate-100"
                onClick={() => {
                  setEditing(false);
                  setScore(mine.score);
                  setComment(mine.comment ?? '');
                  setError(null);
                }}
                type="button"
              >
                Cancelar
              </button>
            ) : null}
          </div>
        </div>
      ) : mine ? (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-slate-700">Tu calificación</p>
            <button
              className="text-[12.5px] font-semibold text-indigo-600 hover:underline"
              onClick={() => {
                setEditing(true);
                setSaved(false);
              }}
              type="button"
            >
              Editar
            </button>
          </div>
          <div className="mt-1">
            <Stars size={16} value={mine.score} />
          </div>
          {mine.comment ? <p className="mt-1 text-[12.5px] leading-5 text-slate-600">{mine.comment}</p> : null}
          {saved ? <p className="mt-1.5 text-[12px] font-medium text-emerald-600">¡Gracias! Guardamos tu calificación.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
