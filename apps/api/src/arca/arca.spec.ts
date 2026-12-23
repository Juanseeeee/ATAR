import { XMLParser } from 'fast-xml-parser';
import * as forge from 'node-forge';
import { ArcaService, signTra } from './arca.service';
import { fiscalAddress } from './company-tax.service';
import { formatCuit, isValidCuit } from './cuit';

describe('CUIT', () => {
  it('valida el dígito verificador', () => {
    expect(isValidCuit('20-12345678-6')).toBe(true);
    expect(isValidCuit('20123456786')).toBe(true);
    expect(isValidCuit('20-12345678-5')).toBe(false);
    expect(isValidCuit('30-71234567-1')).toBe(true);
    expect(isValidCuit('123')).toBe(false);
    expect(isValidCuit('99-12345678-6')).toBe(false);
  });

  it('formatea con guiones', () => {
    expect(formatCuit('30712345671')).toBe('30-71234567-1');
  });
});

describe('ARCA', () => {
  const makeService = (env: Record<string, string> = {}) =>
    new ArcaService({ get: (key: string) => env[key] } as never);

  it('sin certificado no está configurada y no consulta', async () => {
    const service = makeService();
    expect(service.isConfigured()).toBe(false);
    await expect(service.lookup('30-71234567-1')).rejects.toThrow(
      'todavía no está configurada',
    );
  });

  it('rechaza un CUIT inválido antes de ir a ARCA', async () => {
    await expect(makeService().lookup('20-12345678-5')).rejects.toThrow(
      'no es válido',
    );
  });

  it('firma el ticket de acceso con el certificado (CMS con el TRA adentro)', () => {
    const keys = forge.pki.rsa.generateKeyPair(1024);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date();
    cert.validity.notAfter = new Date(Date.now() + 86_400_000);
    const attrs = [{ name: 'commonName', value: 'atar' }];
    cert.setSubject(attrs);
    cert.setIssuer(attrs);
    cert.sign(keys.privateKey, forge.md.sha256.create());

    const tra =
      '<loginTicketRequest><service>ws_sr_constancia_inscripcion</service></loginTicketRequest>';
    const cms = signTra(
      tra,
      forge.pki.certificateToPem(cert),
      forge.pki.privateKeyToPem(keys.privateKey),
    );
    const message = forge.pkcs7.messageFromAsn1(
      forge.asn1.fromDer(forge.util.decode64(cms)),
    ) as forge.pkcs7.PkcsSignedData & {
      rawCapture: { content: forge.asn1.Asn1 };
    };
    expect(message.certificates).toHaveLength(1);
    const content = forge.asn1.toDer(message.rawCapture.content).getBytes();
    expect(content).toContain('ws_sr_constancia_inscripcion');
  });

  it('lee la constancia: razón social, domicilio y condición de IVA', () => {
    const xml = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>
      <ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn>
        <datosGenerales>
          <domicilioFiscal><codPostal>2000</codPostal><descripcionProvincia>SANTA FE</descripcionProvincia><direccion>SAN MARTIN 1234</direccion><localidad>ROSARIO</localidad></domicilioFiscal>
          <estadoClave>ACTIVO</estadoClave><razonSocial>TELAS DEL LITORAL SA</razonSocial><tipoPersona>JURIDICA</tipoPersona>
        </datosGenerales>
        <datosRegimenGeneral>
          <actividad><descripcionActividad>FABRICACION DE ENVASES</descripcionActividad><orden>1</orden></actividad>
          <impuesto><idImpuesto>10</idImpuesto></impuesto><impuesto><idImpuesto>30</idImpuesto></impuesto>
        </datosRegimenGeneral>
      </personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;
    const service = makeService() as unknown as {
      toPerson: (
        taxId: string,
        parsed: Record<string, unknown>,
      ) => ReturnType<ArcaService['lookup']> extends Promise<infer T>
        ? T
        : never;
    };

    const parsed = new XMLParser({
      ignoreAttributes: true,
      removeNSPrefix: true,
      parseTagValue: false,
    }).parse(xml) as Record<string, unknown>;
    const person = service.toPerson('30712345671', parsed);
    expect(person).toMatchObject({
      taxId: '30-71234567-1',
      legalName: 'TELAS DEL LITORAL SA',
      personType: 'JURIDICA',
      status: 'ACTIVO',
      taxCondition: 'Responsable Inscripto',
      activity: 'FABRICACION DE ENVASES',
    });
    expect(fiscalAddress(person)).toBe(
      'SAN MARTIN 1234, ROSARIO, SANTA FE (2000)',
    );
  });

  it('monotributista y persona humana', () => {
    const xml = `<Envelope><Body><getPersona_v2Response><personaReturn>
      <datosGenerales><apellido>PEREZ</apellido><nombre>JUAN</nombre><tipoPersona>FISICA</tipoPersona></datosGenerales>
      <datosMonotributo><categoriaMonotributo><descripcionCategoria>B</descripcionCategoria></categoriaMonotributo></datosMonotributo>
    </personaReturn></getPersona_v2Response></Body></Envelope>`;

    const parsed = new XMLParser({
      ignoreAttributes: true,
      removeNSPrefix: true,
      parseTagValue: false,
    }).parse(xml) as Record<string, unknown>;
    const person = (
      makeService() as unknown as {
        toPerson: (
          t: string,
          p: unknown,
        ) => { legalName: string; taxCondition: string };
      }
    ).toPerson('20123456786', parsed);
    expect(person.legalName).toBe('PEREZ JUAN');
    expect(person.taxCondition).toBe('Monotributo');
  });
});
