import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { XMLParser } from 'fast-xml-parser';
import * as forge from 'node-forge';
import { readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { cuitDigits, formatCuit, isValidCuit } from './cuit';

/**
 * Consulta directa a ARCA (ex AFIP) con el certificado propio de ATAR:
 *
 *  1. WSAA: firma un "ticket de acceso" (TRA) con el certificado y la clave
 *     privada de ATAR y obtiene token + sign (valen 12 horas).
 *  2. Padrón "constancia de inscripción" (ws_sr_constancia_inscripcion,
 *     getPersona_v2): con el CUIT devuelve razón social, domicilio fiscal,
 *     estado y la condición frente al IVA.
 *
 * Variables de entorno (ver docs/arca.md):
 *   ARCA_CUIT            CUIT de ATAR (el que figura en el certificado)
 *   ARCA_CERT / ARCA_KEY certificado y clave en PEM (texto o base64), o
 *   ARCA_CERT_PATH / ARCA_KEY_PATH  rutas a los archivos
 *   ARCA_ENV             "produccion" (por defecto) u "homologacion"
 */

const SERVICE = 'ws_sr_constancia_inscripcion';

const ENDPOINTS = {
  produccion: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
  homologacion: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    padron:
      'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
} as const;

export type ArcaPerson = {
  taxId: string;
  /** Razón social, o "Apellido Nombre" si es persona humana. */
  legalName: string;
  personType: 'FISICA' | 'JURIDICA' | null;
  /** ACTIVO, INACTIVO... (estado de la clave fiscal). */
  status: string | null;
  taxCondition:
    'Responsable Inscripto' | 'Monotributo' | 'Exento' | 'Consumidor Final';
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  /** Actividad principal (si ARCA la informa). */
  activity: string | null;
};

type Ticket = { token: string; sign: string; expiresAt: number };

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

const asArray = <T>(value: T | T[] | undefined | null): T[] =>
  value === undefined || value === null
    ? []
    : Array.isArray(value)
      ? value
      : [value];

/** PEM directo, PEM en base64 (para variables de una sola línea) o ruta. */
function readPem(raw: string | undefined, path: string | undefined) {
  if (raw) {
    const text = raw.includes('-----BEGIN')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8');
    return text.replace(/\\n/g, '\n');
  }
  if (path) return readFileSync(path, 'utf8');
  return null;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

@Injectable()
export class ArcaService {
  private readonly logger = new Logger(ArcaService.name);
  private ticket: Ticket | null = null;
  private pendingTicket: Promise<Ticket> | null = null;
  private readonly cache = new Map<
    string,
    { at: number; person: ArcaPerson }
  >();

  constructor(private readonly config: ConfigService) {}

  private get env() {
    return this.config.get<string>('ARCA_ENV') === 'homologacion'
      ? 'homologacion'
      : 'produccion';
  }

  private credentials() {
    const cuit = cuitDigits(this.config.get<string>('ARCA_CUIT'));
    const cert = readPem(
      this.config.get<string>('ARCA_CERT'),
      this.config.get<string>('ARCA_CERT_PATH'),
    );
    const key = readPem(
      this.config.get<string>('ARCA_KEY'),
      this.config.get<string>('ARCA_KEY_PATH'),
    );
    if (!cuit || !cert || !key) return null;
    return { cuit, cert, key };
  }

  /** ¿Están cargados el CUIT, el certificado y la clave de ATAR? */
  isConfigured() {
    try {
      return this.credentials() !== null;
    } catch {
      return false;
    }
  }

  /** Datos fiscales de un CUIT según ARCA. */
  async lookup(rawTaxId: string): Promise<ArcaPerson> {
    const taxId = cuitDigits(rawTaxId);
    if (!isValidCuit(taxId)) {
      throw new BadRequestException(
        'El CUIT no es válido. Revisá los 11 números.',
      );
    }
    const cached = this.cache.get(taxId);
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) {
      return cached.person;
    }
    const credentials = this.credentials();
    if (!credentials) {
      throw new ServiceUnavailableException(
        'La consulta a ARCA todavía no está configurada.',
      );
    }
    const ticket = await this.getTicket(credentials);
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:a5="http://a5.soap.ws.server.puc.sr/">
  <soapenv:Header/>
  <soapenv:Body>
    <a5:getPersona_v2>
      <token>${escapeXml(ticket.token)}</token>
      <sign>${escapeXml(ticket.sign)}</sign>
      <cuitRepresentada>${credentials.cuit}</cuitRepresentada>
      <idPersona>${taxId}</idPersona>
    </a5:getPersona_v2>
  </soapenv:Body>
</soapenv:Envelope>`;
    const xml = await this.post(ENDPOINTS[this.env].padron, body);
    const parsed = parser.parse(xml) as Record<string, unknown>;
    const fault = this.fault(parsed);
    if (fault) {
      if (/no existe|inexistente|no encontr/i.test(fault)) {
        throw new NotFoundException('ARCA no tiene registrado ese CUIT.');
      }
      throw new ServiceUnavailableException(`ARCA respondió: ${fault}`);
    }
    const person = this.toPerson(taxId, parsed);
    this.cache.set(taxId, { at: Date.now(), person });
    return person;
  }

  // ---------------------------------------------------------------- WSAA

  private async getTicket(credentials: {
    cuit: string;
    cert: string;
    key: string;
  }) {
    const margin = 10 * 60 * 1000;
    if (this.ticket && this.ticket.expiresAt - margin > Date.now()) {
      return this.ticket;
    }
    // ARCA no da un ticket nuevo mientras el anterior siga vigente: se guarda
    // también en disco para sobrevivir a un reinicio del servidor.
    const stored = this.readStoredTicket();
    if (stored && stored.expiresAt - margin > Date.now()) {
      this.ticket = stored;
      return stored;
    }
    if (!this.pendingTicket) {
      this.pendingTicket = this.login(credentials).finally(() => {
        this.pendingTicket = null;
      });
    }
    this.ticket = await this.pendingTicket;
    this.storeTicket(this.ticket);
    return this.ticket;
  }

  private ticketFile() {
    return join(tmpdir(), `atar-arca-${this.env}-${SERVICE}.json`);
  }

  private readStoredTicket(): Ticket | null {
    try {
      return JSON.parse(readFileSync(this.ticketFile(), 'utf8')) as Ticket;
    } catch {
      return null;
    }
  }

  private storeTicket(ticket: Ticket) {
    try {
      writeFileSync(this.ticketFile(), JSON.stringify(ticket));
    } catch {
      // Sin disco escribible: queda solo en memoria.
    }
  }

  /** Firma el TRA (CMS/PKCS#7) con el certificado de ATAR y pide el ticket. */
  private async login(credentials: { cert: string; key: string }) {
    const now = Date.now();
    const iso = (ms: number) =>
      new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const tra = `<?xml version="1.0" encoding="UTF-8"?>
<loginTicketRequest version="1.0">
  <header>
    <uniqueId>${Math.floor(now / 1000)}</uniqueId>
    <generationTime>${iso(now - 10 * 60 * 1000)}</generationTime>
    <expirationTime>${iso(now + 10 * 60 * 1000)}</expirationTime>
  </header>
  <service>${SERVICE}</service>
</loginTicketRequest>`;
    const cms = signTra(tra, credentials.cert, credentials.key);
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov">
  <soapenv:Header/>
  <soapenv:Body>
    <wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms>
  </soapenv:Body>
</soapenv:Envelope>`;
    const xml = await this.post(ENDPOINTS[this.env].wsaa, body);
    const parsed = parser.parse(xml) as Record<string, unknown>;
    const fault = this.fault(parsed);
    if (fault) {
      this.logger.warn(`WSAA: ${fault}`);
      throw new ServiceUnavailableException(
        `No se pudo autenticar con ARCA: ${fault}`,
      );
    }
    const returned = dig(parsed, [
      'Envelope',
      'Body',
      'loginCmsResponse',
      'loginCmsReturn',
    ]);
    const inner = typeof returned === 'string' ? returned : '';
    const ticket = parser.parse(inner) as Record<string, unknown>;
    const token = dig(ticket, ['loginTicketResponse', 'credentials', 'token']);
    const sign = dig(ticket, ['loginTicketResponse', 'credentials', 'sign']);
    const expiration = dig(ticket, [
      'loginTicketResponse',
      'header',
      'expirationTime',
    ]);
    if (typeof token !== 'string' || typeof sign !== 'string') {
      throw new ServiceUnavailableException(
        'ARCA no devolvió el ticket de acceso.',
      );
    }
    return {
      token,
      sign,
      expiresAt:
        typeof expiration === 'string'
          ? new Date(expiration).getTime()
          : now + 11 * 60 * 60 * 1000,
    };
  }

  // ------------------------------------------------------------- comunes

  private async post(url: string, body: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: '""',
        },
        body,
        signal: controller.signal,
      });
      // Los errores SOAP llegan con 500 y un <Fault> en el cuerpo.
      return await response.text();
    } catch (error) {
      this.logger.warn(`ARCA ${url}: ${String(error)}`);
      throw new ServiceUnavailableException(
        'ARCA no responde en este momento. Probá de nuevo en un rato.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private fault(parsed: Record<string, unknown>) {
    const fault = dig(parsed, ['Envelope', 'Body', 'Fault']);
    if (!fault) return null;
    const text = dig(fault, ['faultstring']);
    return typeof text === 'string' ? text : 'error desconocido';
  }

  private toPerson(taxId: string, parsed: Record<string, unknown>): ArcaPerson {
    const ret = dig(parsed, [
      'Envelope',
      'Body',
      'getPersona_v2Response',
      'personaReturn',
    ]) as Record<string, unknown> | undefined;
    if (!ret) throw new NotFoundException('ARCA no tiene registrado ese CUIT.');

    const general = (ret.datosGenerales ?? {}) as Record<string, unknown>;
    const errorConstancia = (ret.errorConstancia ?? {}) as Record<
      string,
      unknown
    >;
    // Si la constancia tiene errores (p. ej. sin impuestos activos), ARCA
    // igual informa el nombre en errorConstancia.
    const fullName = (data: Record<string, unknown>) =>
      [str(data.apellido), str(data.nombre)].filter(Boolean).join(' ');
    const legalName =
      str(general.razonSocial) ||
      fullName(general) ||
      fullName(errorConstancia);
    if (!legalName) {
      const errors = asArray(errorConstancia.error as string | string[]);
      throw new NotFoundException(
        errors[0]
          ? `ARCA: ${String(errors[0])}`
          : 'ARCA no tiene registrado ese CUIT.',
      );
    }

    const domicile = (general.domicilioFiscal ?? {}) as Record<string, unknown>;
    const taxes = asArray(
      (ret.datosRegimenGeneral as Record<string, unknown> | undefined)
        ?.impuesto as Record<string, unknown> | Record<string, unknown>[],
    ).map((tax) => Number(tax.idImpuesto));
    const taxCondition: ArcaPerson['taxCondition'] = ret.datosMonotributo
      ? 'Monotributo'
      : taxes.includes(30)
        ? 'Responsable Inscripto'
        : taxes.includes(32)
          ? 'Exento'
          : 'Consumidor Final';
    const activities = asArray(
      (ret.datosRegimenGeneral as Record<string, unknown> | undefined)
        ?.actividad as Record<string, unknown> | Record<string, unknown>[],
    );
    const main =
      activities.find((activity) => String(activity.orden) === '1') ??
      activities[0];

    const type = str(general.tipoPersona);
    return {
      taxId: formatCuit(taxId),
      legalName,
      personType: type === 'FISICA' || type === 'JURIDICA' ? type : null,
      status: str(general.estadoClave),
      taxCondition,
      address: str(domicile.direccion),
      city: str(domicile.localidad),
      province: str(domicile.descripcionProvincia),
      postalCode: str(domicile.codPostal),
      activity: main ? str(main.descripcionActividad) : null,
    };
  }
}

function str(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return text ? text : null;
}

function dig(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** TRA firmado en CMS (PKCS#7 con el contenido adentro), en base64. */
export function signTra(tra: string, certPem: string, keyPem: string) {
  const certificate = forge.pki.certificateFromPem(certPem);
  const key = forge.pki.privateKeyFromPem(keyPem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(tra, 'utf8');
  p7.addCertificate(certificate);
  p7.addSigner({
    key,
    certificate,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date().toISOString() },
    ],
  });
  p7.sign();
  return forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes());
}
