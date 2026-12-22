import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { ContactLine, EntityDetails, type LegalSection } from '@/components/legal/legal-page';
import { DATA_PROTECTION_BY_COUNTRY, legalEntityLabel } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Política de privacidad | ATAR',
  description: 'Qué datos personales trata ATAR, para qué, con quién los comparte y cómo ejercer tus derechos.',
};

const PROVIDERS = [
  { name: 'Vercel', purpose: 'Alojamiento y entrega del sitio web.' },
  { name: 'Railway', purpose: 'Alojamiento del servidor de la Plataforma.' },
  { name: 'Supabase', purpose: 'Base de datos donde se guarda la información de las cuentas y operaciones.' },
  { name: 'Anthropic', purpose: 'Inteligencia artificial de ATARIA: procesa los mensajes e imágenes que le enviás.' },
  { name: 'ElevenLabs', purpose: 'Voz de ATARIA: convierte tu audio en texto y lee las respuestas en voz alta.' },
  { name: 'Resend', purpose: 'Envío de emails (invitaciones, recuperación de contraseña y avisos).' },
  {
    name: 'Servicios de notificaciones del navegador o del teléfono',
    purpose: 'Entrega de notificaciones push, solo si las activás.',
  },
  { name: 'YouTube (Google)', purpose: 'Reproducción de videos explicativos, solo cuando tocás reproducir.' },
];

const sections: LegalSection[] = [
  {
    id: 'responsable',
    title: 'Responsable del tratamiento',
    body: (
      <>
        <p>
          El responsable de los datos personales que se tratan en ATAR es {legalEntityLabel()}.
        </p>
        <EntityDetails />
        <p>
          Esta política explica qué datos tratamos cuando usás el sitio, la aplicación y ATARIA, para qué los usamos y cuáles son
          tus derechos. Se aplica junto con los <Link href="/legal/terminos">Términos y condiciones</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'datos',
    title: 'Qué datos tratamos',
    body: (
      <>
        <ul>
          <li>
            <strong>Datos de cuenta:</strong> nombre, apellido, email, contraseña (guardada cifrada con un algoritmo de hash; nadie
            puede leerla) y perfil (comprador, proveedor o vendedor).
          </li>
          <li>
            <strong>Datos de la empresa:</strong> razón social, ubicación, rubros, productos, logo, datos de contacto comercial y
            del equipo de ventas.
          </li>
          <li>
            <strong>Actividad comercial:</strong> solicitudes, cotizaciones, pedidos, calificaciones, mensajes entre usuarios y
            documentos que subas.
          </li>
          <li>
            <strong>Lo que compartís con ATARIA:</strong> mensajes de texto, grabaciones de voz e imágenes que le enviás, y sus
            respuestas.
          </li>
          <li>
            <strong>Recepción de mercadería:</strong> nombre, DNI, fecha y hora de quien confirma una entrega con el código QR o
            el enlace de recepción, y las fotos u observaciones que agregue. Se usan para dejar constancia de la entrega entre
            comprador y proveedor.
          </li>
          <li>
            <strong>Datos de facturación:</strong> información necesaria para cobrar comisiones y planes a los proveedores.
          </li>
          <li>
            <strong>Datos técnicos:</strong> dirección IP, tipo de dispositivo y navegador, y registros de uso necesarios para la
            seguridad y el funcionamiento.
          </li>
          <li>
            <strong>Preferencias:</strong> país o región elegidos, configuración de la cuenta y, si las activás, la suscripción a
            notificaciones.
          </li>
        </ul>
        <p>
          No pedimos datos sensibles (salud, religión, origen étnico, etc.) y te pedimos que no los cargues. ATAR no usa
          herramientas de publicidad ni vende datos personales.
        </p>
      </>
    ),
  },
  {
    id: 'finalidades',
    title: 'Para qué los usamos y con qué base legal',
    body: (
      <ul>
        <li>
          <strong>Prestar el servicio</strong> (crear tu cuenta, conectar compradores y proveedores, mostrar perfiles, gestionar
          solicitudes, cotizaciones, pedidos y mensajes): porque es necesario para cumplir el contrato que aceptás con los
          Términos.
        </li>
        <li>
          <strong>Hacer funcionar ATARIA</strong> por texto, voz o imágenes: para prestarte el servicio que pedís al usarla.
        </li>
        <li>
          <strong>Enviarte avisos operativos</strong> (invitaciones, recuperación de contraseña, nuevas cotizaciones, mensajes):
          por ser parte del servicio. Las notificaciones push requieren tu consentimiento, que podés retirar en cualquier momento.
        </li>
        <li>
          <strong>Cobrar comisiones y planes</strong> y cumplir obligaciones contables y fiscales: por obligación legal y por
          contrato.
        </li>
        <li>
          <strong>Seguridad, prevención de fraude y mejora</strong> de la Plataforma: por nuestro interés legítimo en mantener ATAR
          seguro y útil.
        </li>
        <li>
          <strong>Responder requerimientos de autoridades</strong> cuando la ley lo exija.
        </li>
      </ul>
    ),
  },
  {
    id: 'compartir',
    title: 'Con quién compartimos los datos',
    body: (
      <>
        <p>
          <strong>Con otros usuarios</strong>, en la medida necesaria para operar: por ejemplo, el proveedor ve la solicitud y los
          datos de contacto del comprador al que cotiza, y el perfil público de los proveedores es visible en el directorio.
        </p>
        <p>
          <strong>Con proveedores de servicios</strong> que tratan datos por cuenta nuestra, solo para prestar su servicio y con
          obligaciones de confidencialidad y seguridad:
        </p>
        <ul>
          {PROVIDERS.map((provider) => (
            <li key={provider.name}>
              <strong>{provider.name}:</strong> {provider.purpose}
            </li>
          ))}
        </ul>
        <p>
          <strong>Con autoridades</strong>, cuando una ley u orden judicial lo exija. Si en el futuro ATAR se fusiona o se vende,
          los datos podrían transferirse al nuevo titular, que deberá respetar esta política.
        </p>
      </>
    ),
  },
  {
    id: 'transferencias',
    title: 'Transferencias internacionales',
    body: (
      <p>
        Algunos de estos proveedores alojan o procesan datos fuera de tu país (por ejemplo, en Estados Unidos o Brasil). En esos
        casos exigimos garantías adecuadas de protección, como cláusulas contractuales y medidas de seguridad, conforme a la
        normativa aplicable. Al usar ATAR entendés que tus datos pueden tratarse en esos países con esas garantías.
      </p>
    ),
  },
  {
    id: 'conservacion',
    title: 'Cuánto tiempo los guardamos',
    body: (
      <>
        <p>
          Guardamos los datos mientras tu cuenta esté activa. Si la das de baja, los eliminamos o anonimizamos, salvo los que
          debamos conservar por obligaciones legales, contables o fiscales, o para defendernos ante reclamos, durante los plazos
          que fije la ley.
        </p>
        <p>
          Los links de recuperación de contraseña vencen en 1 hora y las invitaciones a vendedores en 7 días. Las grabaciones de
          voz se usan para transcribirlas en el momento: ATAR no las guarda.
        </p>
      </>
    ),
  },
  {
    id: 'derechos',
    title: 'Tus derechos',
    body: (
      <>
        <p>Según la ley de tu país, podés:</p>
        <ul>
          <li>Acceder a tus datos y saber cómo los tratamos.</li>
          <li>Rectificarlos o actualizarlos (muchos los podés editar desde tu cuenta).</li>
          <li>Pedir que los eliminemos o que dejemos de tratarlos (cancelación, supresión u oposición).</li>
          <li>Pedir una copia en formato de uso común (portabilidad), cuando corresponda.</li>
          <li>Retirar tu consentimiento, por ejemplo desactivando las notificaciones.</li>
        </ul>
        <p>
          Para ejercerlos, <ContactLine /> desde el email de tu cuenta. Te respondemos dentro de los plazos que fije la ley
          aplicable. Si no quedás conforme, podés reclamar ante la autoridad de protección de datos de tu país.
        </p>
      </>
    ),
  },
  {
    id: 'ley',
    title: 'Ley aplicable según tu país',
    body: (
      <>
        <p>
          ATAR opera en Latinoamérica. El tratamiento de tus datos se rige por la normativa de protección de datos del país desde
          el que usás la Plataforma, entre otras:
        </p>
        <ul>
          {DATA_PROTECTION_BY_COUNTRY.map((row) => (
            <li key={row.country}>
              <strong>{row.country}:</strong> {row.law}
            </li>
          ))}
        </ul>
      </>
    ),
  },
  {
    id: 'seguridad',
    title: 'Seguridad',
    body: (
      <p>
        Usamos conexiones cifradas (HTTPS), contraseñas guardadas con hash, links de un solo uso guardados sin el token original
        y accesos limitados por perfil y por empresa. Ningún sistema es infalible: si detectamos un incidente que afecte tus
        datos, te avisaremos y actuaremos según la ley.
      </p>
    ),
  },
  {
    id: 'menores',
    title: 'Menores de edad',
    body: <p>ATAR es una plataforma para empresas y no está dirigida a menores de edad. No recolectamos datos de menores a sabiendas.</p>,
  },
  {
    id: 'cookies',
    title: 'Cookies y almacenamiento local',
    body: (
      <p>
        ATAR no usa cookies de publicidad ni de seguimiento. Usa almacenamiento local del navegador solo para funcionar (por
        ejemplo, mantener tu sesión iniciada). Detalle en la <Link href="/legal/cookies">Política de cookies</Link>.
      </p>
    ),
  },
  {
    id: 'cambios',
    title: 'Cambios en esta política',
    body: (
      <p>
        Si actualizamos esta política, cambiaremos la fecha de arriba y, si el cambio es relevante, te avisaremos en la
        Plataforma o por email.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      current="/legal/privacidad"
      intro={
        <p>
          Tu información es tuya. Acá te contamos, sin vueltas, qué datos usamos, para qué y qué podés hacer con ellos.
        </p>
      }
      sections={sections}
      title="Política de privacidad"
    />
  );
}
