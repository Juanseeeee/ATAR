import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { ContactLine, EntityDetails, type LegalSection } from '@/components/legal/legal-page';
import { legalEntityLabel } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Términos y condiciones | ATAR',
  description: 'Condiciones de uso de ATAR, la red comercial B2B de la industria de la rafia.',
};

const sections: LegalSection[] = [
  {
    id: 'aceptacion',
    title: 'Quiénes somos y aceptación',
    body: (
      <>
        <p>
          Estos Términos y condiciones (los &quot;Términos&quot;) regulan el uso del sitio, la aplicación y los servicios de ATAR
          (la &quot;Plataforma&quot;), operados por {legalEntityLabel()}.
        </p>
        <EntityDetails />
        <p>
          Al crear una cuenta, iniciar sesión o usar la Plataforma aceptás estos Términos, la{' '}
          <Link href="/legal/privacidad">Política de privacidad</Link> y la <Link href="/legal/cookies">Política de cookies</Link>.
          Si usás ATAR en nombre de una empresa, declarás que tenés facultades para obligarla. Si no estás de acuerdo, no uses la
          Plataforma.
        </p>
      </>
    ),
  },
  {
    id: 'servicio',
    title: 'Qué es ATAR',
    body: (
      <>
        <p>
          ATAR es una plataforma de intermediación entre empresas (B2B) que conecta compradores con proveedores de la industria de
          la rafia y afines. Permite publicar solicitudes, recibir y comparar cotizaciones, chatear, gestionar pedidos y usar
          ATARIA, un asistente con inteligencia artificial.
        </p>
        <p>
          <strong>ATAR no compra, no vende ni fabrica los productos</strong> que se ofrecen, y no es parte de los contratos que
          celebren compradores y proveedores. Cada proveedor es el único responsable de sus productos, precios, plazos, calidad,
          facturación, garantías y entregas, y cada comprador de los pagos y condiciones que acuerde. ATAR no garantiza que una
          operación se concrete ni el cumplimiento de las partes.
        </p>
      </>
    ),
  },
  {
    id: 'cuentas',
    title: 'Cuentas y perfiles',
    body: (
      <>
        <p>La Plataforma tiene tres perfiles:</p>
        <ul>
          <li>
            <strong>Comprador:</strong> empresa que busca productos, publica solicitudes y contrata.
          </li>
          <li>
            <strong>Proveedor:</strong> empresa que ofrece productos, cotiza y administra su equipo de ventas.
          </li>
          <li>
            <strong>Vendedor:</strong> persona que atiende clientes en nombre de un proveedor. Lo da de alta la empresa
            proveedora, que es responsable de los actos que sus vendedores realicen en la Plataforma.
          </li>
        </ul>
        <p>Para usar ATAR tenés que:</p>
        <ul>
          <li>Ser mayor de edad y tener capacidad legal para contratar.</li>
          <li>Dar información verdadera, completa y actualizada, tuya y de tu empresa.</li>
          <li>
            Cuidar tu contraseña. Sos responsable de lo que se haga desde tu cuenta y tenés que avisarnos enseguida si sospechás
            de un uso no autorizado.
          </li>
        </ul>
        <p>Las cuentas son personales: no se pueden ceder ni compartir.</p>
      </>
    ),
  },
  {
    id: 'uso',
    title: 'Uso permitido',
    body: (
      <>
        <p>Te comprometés a usar ATAR de buena fe y conforme a la ley. En particular, no está permitido:</p>
        <ul>
          <li>Publicar información falsa, engañosa o de terceros sin autorización.</li>
          <li>Ofrecer productos ilegales, falsificados o que infrinjan derechos de terceros.</li>
          <li>Usar la Plataforma para enviar spam, contactar usuarios con fines ajenos a ATAR o desviar operaciones para evitar las comisiones.</li>
          <li>Acosar, discriminar o amenazar a otros usuarios.</li>
          <li>
            Extraer datos de forma automatizada (scraping), interferir con el funcionamiento, vulnerar la seguridad o intentar
            acceder a cuentas ajenas.
          </li>
          <li>Usar ATARIA para generar contenido ilícito o para fines distintos de la actividad comercial.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'operaciones',
    title: 'Solicitudes, cotizaciones y pedidos',
    body: (
      <>
        <p>
          Una cotización es una oferta del proveedor, válida en las condiciones y plazos que el proveedor indique. Cuando el
          comprador la acepta, el acuerdo queda celebrado directamente entre comprador y proveedor.
        </p>
        <p>
          ATAR puede mostrar estados del pedido, mensajes y documentos (por ejemplo, PDF de pedidos) para facilitar el seguimiento.
          Esa información la cargan los usuarios y no reemplaza la documentación comercial o fiscal que las partes deban emitir.
        </p>
      </>
    ),
  },
  {
    id: 'ataria',
    title: 'ATARIA, el asistente con inteligencia artificial',
    body: (
      <>
        <p>
          ATARIA te ayuda a armar pedidos, buscar proveedores, resumir tu actividad y responder consultas, por texto, voz o
          imágenes. Sus respuestas se generan automáticamente y{' '}
          <strong>pueden contener errores o información incompleta</strong>. Revisá siempre los datos antes de enviar un pedido,
          una cotización o tomar una decisión comercial.
        </p>
        <p>
          Lo que escribís, decís o adjuntás en ATARIA se procesa con proveedores de inteligencia artificial y de voz, como se
          explica en la <Link href="/legal/privacidad">Política de privacidad</Link>. No incluyas datos sensibles que no sean
          necesarios para tu consulta.
        </p>
      </>
    ),
  },
  {
    id: 'precios',
    title: 'Precios, comisiones y planes',
    body: (
      <>
        <p>Registrarse y publicar solicitudes como comprador no tiene costo.</p>
        <p>
          ATAR cobra una comisión por las operaciones que se concretan a través de la Plataforma. El precio que ve el comprador
          puede incluir esa comisión y, cuando corresponde, la del vendedor que atiende la operación. Los porcentajes vigentes se
          informan en la Plataforma antes de cotizar.
        </p>
        <p>
          Los proveedores pueden contratar planes de posicionamiento pagos, que mejoran su visibilidad en los resultados y en
          ATARIA. El orden de los resultados combina la relevancia para la búsqueda con esos planes. Los precios, medios de pago y
          condiciones de cada plan se informan antes de contratarlo. Los montos se facturan según la normativa del país que
          corresponda.
        </p>
        <p>
          Podemos modificar comisiones y planes con aviso previo. Los cambios no afectan operaciones ya aceptadas ni períodos ya
          pagados.
        </p>
      </>
    ),
  },
  {
    id: 'trazabilidad',
    title: 'Trazabilidad de las operaciones',
    body: (
      <>
        <p>
          Cada consulta recibe un número de operación único (por ejemplo, ATAR-2026-000158) que identifica también a sus
          cotizaciones, a la orden de compra y a cada entrega. El comprador puede agregar además su propia numeración de orden
          de compra.
        </p>
        <p>
          El proveedor que acepta una orden de compra a través de ATAR se compromete a: (a) incluir en su factura y en su remito
          la referencia de la operación y de la orden de compra que le indica la Plataforma; (b) informar en la Plataforma cada
          despacho, total o parcial; y (c) registrar las facturas y notas de crédito de la operación.
        </p>
        <p>
          El comprador confirma lo que recibe en cada entrega (conforme, con diferencias o rechazado), desde la Plataforma o con
          el código QR o enlace de recepción, que puede usar cualquier persona que reciba la mercadería en su nombre. La falta
          de confirmación no se considera recepción conforme: ATAR puede pedir el remito firmado u otra constancia.
        </p>
        <p>
          La comisión de ATAR se calcula sobre lo que el comprador recibió y aceptó en cada entrega, aunque la orden siga abierta.
          ATAR puede ofrecer al comprador una bonificación sobre las compras recibidas dentro de la Plataforma; su porcentaje y
          forma de uso se informan en la Plataforma.
        </p>
      </>
    ),
  },
  {
    id: 'contenido',
    title: 'Contenido de los usuarios',
    body: (
      <>
        <p>
          Sos responsable del contenido que publicás (datos de empresa, productos, fotos, logos, mensajes y documentos) y declarás
          que tenés derecho a usarlo.
        </p>
        <p>
          Nos das una licencia no exclusiva, gratuita y por el tiempo en que el contenido esté publicado, para alojarlo,
          mostrarlo y adaptarlo dentro de la Plataforma y en su promoción (por ejemplo, mostrar tu perfil en el directorio de
          proveedores). Podemos retirar contenido que infrinja estos Términos o la ley.
        </p>
      </>
    ),
  },
  {
    id: 'propiedad',
    title: 'Propiedad intelectual',
    body: (
      <p>
        La marca ATAR, ATARIA, el diseño, el software y los contenidos propios de la Plataforma pertenecen a su titular o a sus
        licenciantes. No podés copiarlos, modificarlos ni usarlos fuera de lo que permite el uso normal de ATAR.
      </p>
    ),
  },
  {
    id: 'responsabilidad',
    title: 'Disponibilidad y responsabilidad',
    body: (
      <>
        <p>
          Trabajamos para que ATAR funcione sin interrupciones, pero puede tener fallas, mantenimientos o demoras. La Plataforma
          se ofrece &quot;tal como está&quot;.
        </p>
        <p>
          En la medida que lo permita la ley aplicable, ATAR no responde por: las operaciones entre usuarios y su cumplimiento;
          la exactitud de la información que cargan los usuarios o que genera ATARIA; daños indirectos, lucro cesante o pérdida
          de oportunidades de negocio; ni por hechos fuera de nuestro control razonable.
        </p>
        <p>
          Nada de estos Términos limita los derechos que la ley te reconozca de forma irrenunciable, incluidos los de las normas
          de defensa del consumidor cuando sean aplicables.
        </p>
      </>
    ),
  },
  {
    id: 'baja',
    title: 'Suspensión y baja',
    body: (
      <>
        <p>
          Podés dar de baja tu cuenta cuando quieras; para eso, <ContactLine />. Las operaciones en curso y las sumas adeudadas
          siguen vigentes hasta completarse.
        </p>
        <p>
          Podemos suspender o cerrar cuentas que incumplan estos Términos, pongan en riesgo a otros usuarios o a la Plataforma, o
          por orden de autoridad competente. Cuando sea posible, te avisaremos antes y te explicaremos el motivo.
        </p>
      </>
    ),
  },
  {
    id: 'cambios',
    title: 'Cambios en los Términos',
    body: (
      <p>
        Podemos actualizar estos Términos. Si el cambio es relevante, te lo avisaremos en la Plataforma o por email con
        anticipación razonable. Si seguís usando ATAR después de la fecha de entrada en vigencia, se entiende que aceptás la
        nueva versión. Si no estás de acuerdo, podés dar de baja tu cuenta.
      </p>
    ),
  },
  {
    id: 'ley',
    title: 'Ley aplicable y jurisdicción',
    body: (
      <>
        <p>
          ATAR opera en distintos países de Latinoamérica. Estos Términos se rigen por las leyes del país en el que el usuario
          utiliza la Plataforma, y cualquier conflicto se somete a los tribunales competentes de ese país, sin perjuicio de los
          derechos irrenunciables que la ley local te reconozca.
        </p>
        <p>
          Antes de iniciar un reclamo te pedimos que nos contactes: la mayoría de los problemas se resuelven más rápido
          hablando.
        </p>
      </>
    ),
  },
  {
    id: 'contacto',
    title: 'Contacto',
    body: (
      <p>
        Para consultas sobre estos Términos, <ContactLine />.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      current="/legal/terminos"
      intro={
        <p>
          Estas son las reglas para usar ATAR. Las escribimos para que se entiendan: leelas antes de crear tu cuenta.
        </p>
      }
      sections={sections}
      title="Términos y condiciones"
    />
  );
}
