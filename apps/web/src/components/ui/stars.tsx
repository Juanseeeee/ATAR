'use client';

/** Estrellas de 1 a 5: solo lectura, o para elegir si se pasa `onChange`. */
export default function Stars({
  value,
  onChange,
  size = 18,
  label,
}: {
  value: number;
  onChange?: (score: number) => void;
  size?: number;
  label?: string;
}) {
  return (
    <span aria-label={label ?? `${value} de 5 estrellas`} className="inline-flex items-center gap-0.5" role={onChange ? 'radiogroup' : 'img'}>
      {[1, 2, 3, 4, 5].map((score) => {
        const fill = Math.max(0, Math.min(1, value - (score - 1)));
        const star = (
          <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
            <defs>
              <linearGradient id={`star-${score}-${Math.round(fill * 100)}`}>
                <stop offset={`${fill * 100}%`} stopColor="#f59e0b" />
                <stop offset={`${fill * 100}%`} stopColor="#e2e8f0" />
              </linearGradient>
            </defs>
            <path
              d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"
              fill={`url(#star-${score}-${Math.round(fill * 100)})`}
            />
          </svg>
        );
        if (!onChange) return <span key={score}>{star}</span>;
        return (
          <button
            aria-checked={Math.round(value) === score}
            aria-label={`${score} ${score === 1 ? 'estrella' : 'estrellas'}`}
            className="rounded transition hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
            key={score}
            onClick={() => onChange(score)}
            role="radio"
            type="button"
          >
            {star}
          </button>
        );
      })}
    </span>
  );
}
