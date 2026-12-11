import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEGAL } from '@/lib/legal';

export type LegalSection = { id: string; title: string; body: ReactNode };

const LEGAL_LINKS = [
  { href: '/legal/terminos', label: 'Términos y condiciones' },
  { href: '/legal/privacidad', label: 'Política de privacidad' },
  { href: '/legal/cookies', label: 'Política de cookies' },
];

/** Página legal con índice lateral y secciones numeradas. */
export default function LegalPage({
  current,
  title,
  intro,
  sections,
}: {
  current: string;
  title: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <main className="bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-10 sm:px-6 lg:pt-14">
        <nav aria-label="Documentos legales" className="flex flex-wrap gap-2">
          {LEGAL_LINKS.map((link) => (
            <Link
              aria-current={link.href === current ? 'page' : undefined}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                link.href === current
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:border-slate-500 hover:text-slate-900'
              }`}
              href={link.href}
              key={link.href}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <header className="mt-6 max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">Última actualización: {LEGAL.lastUpdated}</p>
          <div className="mt-5 space-y-3 text-[15px] leading-7 text-slate-700">{intro}</div>
        </header>

        <div className="mt-10 grid gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Contenido</p>
              <ol className="mt-3 space-y-2 text-sm">
                {sections.map((section, index) => (
                  <li key={section.id}>
                    <a className="text-slate-600 transition hover:text-indigo-600" href={`#${section.id}`}>
                      {index + 1}. {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </aside>

          <article className="max-w-3xl space-y-10 rounded-[24px] border border-slate-200 bg-white p-6 sm:p-10">
            {sections.map((section, index) => (
              <section className="scroll-mt-24" id={section.id} key={section.id}>
                <h2 className="text-xl font-bold text-slate-950">
                  {index + 1}. {section.title}
                </h2>
                <div className="mt-3 space-y-3 text-[15px] leading-7 text-slate-700 [&_a]:font-semibold [&_a]:text-indigo-600 [&_a:hover]:text-indigo-500 [&_li]:pl-1 [&_strong]:text-slate-900 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
                  {section.body}
                </div>
              </section>
            ))}
          </article>
        </div>
      </div>
    </main>
  );
}

/** "escribinos a X" o, si todavía no hay email legal cargado, la página de contacto. */
export function ContactLine() {
  return LEGAL.privacyEmail ? (
    <>
      escribinos a <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>
    </>
  ) : (
    <>
      escribinos desde la página de <Link href="/contacto">Contacto</Link>
    </>
  );
}

/** Identificación del titular (solo los datos que estén cargados). */
export function EntityDetails() {
  const rows = [
    LEGAL.entityName ? `Razón social: ${LEGAL.entityName}` : null,
    LEGAL.taxId ? `Identificación tributaria: ${LEGAL.taxId}` : null,
    LEGAL.address ? `Domicilio: ${LEGAL.address}` : null,
    LEGAL.privacyEmail ? `Email: ${LEGAL.privacyEmail}` : null,
  ].filter((row): row is string => row !== null);
  if (rows.length === 0) return null;
  return (
    <ul>
      {rows.map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );
}
