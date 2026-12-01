'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { atarApi, type LocalityRecord } from '@/lib/atar-api';

/**
 * Buscador de localidades de Argentina (lista oficial con coordenadas). Lo
 * usan comprador y vendedor para cargar su ubicación: con eso el asistente
 * ordena proveedores por distancia.
 */
export default function LocationPicker({
  onSelect,
  placeholder = 'Escribí tu localidad (ej.: Balcarce)',
  autoFocus = false,
  disabled = false,
}: {
  onSelect: (locality: LocalityRecord) => void;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocalityRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const listId = useId();
  const requestRef = useRef(0);

  useEffect(() => {
    const value = query.trim();
    // Con menos de 2 letras la lista no se muestra (ver el render): no hace falta vaciarla.
    if (value.length < 2) return;
    const requestId = ++requestRef.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      atarApi
        .searchLocalities(value)
        .then((found) => {
          if (requestId !== requestRef.current) return;
          setResults(found);
          setActive(0);
          setOpen(true);
        })
        .catch(() => {
          if (requestId === requestRef.current) setResults([]);
        })
        .finally(() => {
          if (requestId === requestRef.current) setLoading(false);
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  function choose(locality: LocalityRecord) {
    onSelect(locality);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  return (
    <div className="relative">
      <input
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open}
        autoFocus={autoFocus}
        className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[14px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#3b5bdb] focus:ring-2 focus:ring-[#3b5bdb]/15 disabled:opacity-60"
        disabled={disabled}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={(event) => {
          if (!open || results.length === 0) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActive((value) => Math.min(results.length - 1, value + 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActive((value) => Math.max(0, value - 1));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            choose(results[active]);
          } else if (event.key === 'Escape') {
            setOpen(false);
          }
        }}
        placeholder={placeholder}
        role="combobox"
        type="text"
        value={query}
      />
      {loading ? (
        <span className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-[#3b5bdb]" />
      ) : null}
      {open && query.trim().length >= 2 ? (
        <ul
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          id={listId}
          role="listbox"
        >
          {results.length === 0 && !loading ? (
            <li className="px-3.5 py-2.5 text-[13px] text-slate-500">No encontramos esa localidad.</li>
          ) : null}
          {results.map((locality, index) => (
            <li
              aria-selected={index === active}
              className={`cursor-pointer px-3.5 py-2 text-[14px] ${index === active ? 'bg-[#eef2ff]' : 'hover:bg-slate-50'}`}
              id={`${listId}-${index}`}
              key={locality.id}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(locality);
              }}
              onMouseEnter={() => setActive(index)}
              role="option"
            >
              <span className="font-medium text-slate-900">{locality.name}</span>
              <span className="text-slate-500">
                {' '}
                · {locality.department && locality.department !== locality.name ? `${locality.department}, ` : ''}
                {locality.province}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function localityLabel(locality: { name: string; province: string }) {
  return locality.name === locality.province ? locality.name : `${locality.name}, ${locality.province}`;
}
