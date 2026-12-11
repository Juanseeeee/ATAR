import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { ContactLine, type LegalSection } from '@/components/legal/legal-page';

export const metadata: Metadata = {
  title: 'Política de cookies | ATAR',
  description: 'Qué cookies y almacenamiento local usa ATAR y cómo gestionarlos.',
};

/** Lo que ATAR guarda en el navegador (todo es necesario o de preferencia del usuario). */
const STORAGE_ITEMS: { name: string; purpose: string; duration: string; type: string }[] = [
  { name: 'atar.session', purpose: 'Mantener tu sesión iniciada.', duration: 'Hasta que cerrás sesión (la sesión vence a los 7 días).', type: 'Necesario' },
  { name: 'atar.activeCompanyId', purpose: 'Recordar con qué empresa estás trabajando si participás en más de una.', duration: 'Hasta que cambies de empresa o lo borres.', type: 'Necesario' },
  { name: 'atar.region', purpose: 'Recordar el país elegido para mostrar los nombres de productos de tu región.', duration: 'Hasta que lo borres.', type: 'Preferencia' },
  { name: 'atar:buyer:advisor', purpose: 'Conservar tu conversación con ATARIA si recargás la página (sessionStorage).', duration: 'Hasta que cerrás la pestaña.', type: 'Necesario' },
  { name: 'atar:ataria:pending', purpose: 'Guardar lo que le pediste a ATARIA antes de iniciar sesión, para armar tu solicitud después.', duration: 'Hasta que creás la solicitud.', type: 'Necesario' },
  { name: 'atar:buyer:new-request:v2', purpose: 'Guardar el borrador de una solicitud sin enviar.', duration: 'Hasta enviarla o descartarla.', type: 'Necesario' },
  { name: 'atar:buyer:favorites', purpose: 'Recordar tus proveedores favoritos.', duration: 'Hasta que lo borres.', type: 'Preferencia' },
  { name: 'atar:buyer:settings, atar:supplier:settings, atar:supplier:settings-extra', purpose: 'Guardar la configuración de tu panel.', duration: 'Hasta que lo borres.', type: 'Preferencia' },
  { name: 'atar:buyer:assistant-voice', purpose: 'Recordar si querés que ATARIA te responda en voz alta.', duration: 'Hasta que lo borres.', type: 'Preferencia' },
  { name: 'atar:assistant:intro-seen, atar:buyer:new-request-cta-seen, atar:seller:summary-day', purpose: 'No volver a mostrarte presentaciones y resúmenes que ya viste.', duration: 'Hasta que lo borres.', type: 'Preferencia' },
  { name: 'atar.push.endpoint', purpose: 'Recordar la suscripción a notificaciones push, solo si las activaste.', duration: 'Hasta que las desactives.', type: 'Necesario' },
  { name: 'atar:cookie-notice', purpose: 'Recordar que ya viste el aviso de cookies.', duration: 'Hasta que lo borres.', type: 'Necesario' },
];

const sections: LegalSection[] = [
  {
    id: 'que-son',
    title: 'Qué son las cookies y tecnologías similares',
    body: (
      <p>
        Las cookies son pequeños archivos que un sitio guarda en tu navegador. Otras tecnologías parecidas, como el
        almacenamiento local (localStorage), cumplen la misma función de recordar información en tu dispositivo. En esta
        política llamamos &quot;cookies&quot; a todas ellas.
      </p>
    ),
  },
  {
    id: 'resumen',
    title: 'Lo que usa ATAR',
    body: (
      <>
        <p>
          <strong>ATAR no usa cookies de publicidad, de analítica ni de seguimiento</strong>, y no comparte con terceros
          información sobre tu navegación. Solo usamos almacenamiento local para que la Plataforma funcione y para recordar tus
          preferencias.
        </p>
        <p>
          Por eso no te pedimos que aceptes cookies: las que usamos son necesarias para prestarte el servicio que pedís o
          recuerdan elecciones que vos mismo hiciste. Si en el futuro sumamos cookies no esenciales, te pediremos tu
          consentimiento antes de activarlas y actualizaremos esta política.
        </p>
      </>
    ),
  },
  {
    id: 'detalle',
    title: 'Detalle del almacenamiento',
    body: (
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-[0.08em] text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Nombre</th>
              <th className="px-4 py-3 font-semibold">Para qué sirve</th>
              <th className="px-4 py-3 font-semibold">Duración</th>
              <th className="px-4 py-3 font-semibold">Tipo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {STORAGE_ITEMS.map((item) => (
              <tr className="align-top" key={item.name}>
                <td className="px-4 py-3 font-mono text-xs text-slate-800">{item.name}</td>
                <td className="px-4 py-3 text-slate-700">{item.purpose}</td>
                <td className="px-4 py-3 text-slate-600">{item.duration}</td>
                <td className="px-4 py-3 text-slate-600">{item.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: 'terceros',
    title: 'Servicios de terceros',
    body: (
      <ul>
        <li>
          <strong>Videos de YouTube:</strong> usamos el modo de privacidad mejorada (youtube-nocookie.com) y el video recién se
          carga cuando tocás reproducir. A partir de ese momento, Google puede guardar información en tu navegador según su
          propia política de privacidad.
        </li>
        <li>
          <strong>Notificaciones push:</strong> si las activás, tu navegador o teléfono se suscribe al servicio de notificaciones
          de su fabricante (por ejemplo Google, Apple o Mozilla) para poder recibirlas.
        </li>
      </ul>
    ),
  },
  {
    id: 'gestionar',
    title: 'Cómo gestionarlas',
    body: (
      <>
        <p>
          Podés borrar el almacenamiento de ATAR desde la configuración de tu navegador, en la sección de privacidad o datos de
          sitios. También podés bloquearlo, pero entonces no vas a poder mantener la sesión iniciada ni usar partes de la
          Plataforma.
        </p>
        <p>Cerrar sesión elimina los datos de tu sesión de ese dispositivo.</p>
      </>
    ),
  },
  {
    id: 'contacto',
    title: 'Más información',
    body: (
      <p>
        Para saber cómo tratamos tus datos personales leé la <Link href="/legal/privacidad">Política de privacidad</Link>. Si
        tenés dudas, <ContactLine />.
      </p>
    ),
  },
];

export default function CookiesPage() {
  return (
    <LegalPage
      current="/legal/cookies"
      intro={<p>Corto y claro: ATAR solo guarda en tu navegador lo necesario para funcionar. Acá está el detalle.</p>}
      sections={sections}
      title="Política de cookies"
    />
  );
}
