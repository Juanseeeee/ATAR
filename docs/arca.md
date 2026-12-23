# Verificación de empresas con ARCA

ATAR consulta ARCA (ex AFIP) **directamente, con su propio certificado digital**:
con el CUIT obtiene la razón social, el domicilio fiscal, el estado y la condición
frente al IVA, completa esos datos de la empresa y la marca como **verificada**.

- **Dónde se usa:**
  - **Configuración → Datos para documentos:** el botón **"Verificar con ARCA"**,
    al lado del CUIT, completa y guarda los datos.
  - **Registro:** el campo **CUIT de la empresa** es opcional. Si se carga, la
    cuenta se crea y en segundo plano se completan los datos fiscales.
- **Sin certificado** el sistema igual valida el CUIT (los 11 números y el dígito
  verificador), pero no consulta ARCA y el botón no aparece.

## Cómo se conecta

1. **WSAA:** ATAR firma un pedido de acceso con su certificado y ARCA le devuelve
   un ticket. El ticket dura 12 horas y se guarda en memoria y en el disco temporal.
2. **Padrón "Constancia de inscripción"** (`ws_sr_constancia_inscripcion`, método
   `getPersona_v2`): con el ticket se consulta el CUIT.

El código está en `apps/api/src/arca/`.

## Qué tiene que tramitar el titular de ATAR (una vez)

Lo hace la persona con **clave fiscal nivel 3** del CUIT de ATAR.

1. **Generar la clave privada y el pedido de certificado** en una computadora
   con OpenSSL. Reemplazá el CUIT por el de ATAR, sin guiones:

   ```bash
   openssl genrsa -out atar-arca.key 2048
   openssl req -new -key atar-arca.key -out atar-arca.csr \
     -subj "/C=AR/O=ATAR/CN=atar-padron/serialNumber=CUIT 30XXXXXXXXX"
   ```

   La clave privada (`atar-arca.key`) **no se comparte ni se sube a ningún lado**.
   Solo va a la variable de entorno del servidor.

2. **Obtener el certificado:**
   - En ARCA, con clave fiscal, entrá a **"Administración de Certificados Digitales"**.
     Si no aparece, adherilo desde "Administrador de Relaciones de Clave Fiscal".
   - Creá un alias (por ejemplo `atar-padron`), subí el archivo `atar-arca.csr` y
     descargá el certificado (`.crt`).

3. **Autorizar el servicio:**
   - Entrá a **"Administrador de Relaciones de Clave Fiscal"** → **Nueva relación**.
   - Buscá **ARCA → Web Services → "Consulta de Constancia de Inscripción"**
     (`ws_sr_constancia_inscripcion`).
   - Como representante, elegí el certificado (computador fiscal) del paso 2.

4. **Cargar las variables de entorno** en el servidor de la API (Render u otro):

   | Variable | Valor |
   |---|---|
   | `ARCA_CUIT` | CUIT de ATAR (el del certificado) |
   | `ARCA_CERT` | contenido del `.crt` (PEM) o el mismo contenido en base64 |
   | `ARCA_KEY` | contenido de `atar-arca.key` (PEM) o en base64 |
   | `ARCA_ENV` | `produccion` (por defecto) u `homologacion` para pruebas |

   En vez de `ARCA_CERT` y `ARCA_KEY` se pueden usar `ARCA_CERT_PATH` y
   `ARCA_KEY_PATH`, con la ruta a cada archivo.

### Probar antes en homologación (opcional)

ARCA tiene un entorno de pruebas con su propio certificado. Se tramita desde
**"WSASS – Autogestión Certificados Homologación"** y ahí mismo se autoriza
`ws_sr_constancia_inscripcion`. Para usarlo, poné `ARCA_ENV=homologacion` con ese
certificado. Los datos de prueba no son reales.

## Qué guarda ATAR de la empresa

| Dato | Origen en ARCA |
|---|---|
| Razón social | `razonSocial` o, si es persona humana, apellido y nombre |
| CUIT | el consultado, con guiones |
| Condición frente al IVA | Monotributo si tiene régimen de monotributo; Responsable Inscripto si tiene el impuesto IVA (30); Exento si tiene IVA exento (32); si no, Consumidor Final |
| Domicilio fiscal | dirección, localidad, provincia y código postal |
| Verificada | fecha de la consulta (`taxVerifiedAt`); se borra si después cambian el CUIT a mano |

## Otros países

Por ahora solo Argentina. Para cada país hace falta su propio servicio:
SII en Chile, SAT en México, DIAN en Colombia, etc. El CUIT solo se valida cuando
la empresa es de Argentina.
