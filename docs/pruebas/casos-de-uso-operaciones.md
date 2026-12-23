# Casos de uso de operaciones — guía de prueba

Esta guía sirve para probar a mano, de punta a punta, los flujos actuales de ATAR: cotización, orden de compra, entregas (totales, parciales, con faltante, rechazadas), factura del proveedor, comisiones, deuda con ATAR, ATARIA y alta de empresas con CUIT.

Cada caso tiene **pasos**, **qué tenés que ver** y **cómo se calcula la comisión**. Los casos C01–C07 también están automatizados (ver al final) y pasaron 7/7.

---

## 1. Cuentas de prueba

Contraseña de todas: `QaAtar2026!`

| Perfil | Usuario | Empresa | CUIT |
|---|---|---|---|
| Comprador | qa.comprador@atar.test | QA Comprador SA | 30-71234567-1 |
| Proveedor (dueño) | qa.proveedor@atar.test | QA Proveedor SRL | 30-70000000-8 |
| Vendedor de QA Proveedor | qa.vendedor@atar.test | QA Proveedor SRL | — |
| Otro proveedor (competencia) | qa.proveedor2@atar.test | QA Proveedor Dos SA | — |

Para ver lo de ATAR (liquidaciones, operaciones de todas las empresas) usá una cuenta administradora.

Sugerencia: abrí cada perfil en una ventana distinta (o en una ventana privada) para pasar de uno a otro sin cerrar sesión.

## 2. Cómo se calcula la plata (para revisar los números)

Con los valores actuales: **comisión ATAR 1%** y **comisión del vendedor 1%**.

- **Precio neto**: lo que carga el proveedor. Es lo que él cobra.
- **Precio al cliente** = neto + comisión ATAR + comisión del vendedor. Ejemplo: neto $1.000 → el cliente ve $1.020. El comprador **nunca** ve el neto ni las comisiones.
- **Comisión ATAR**: se genera **por cada entrega**, cuando el cliente confirma la recepción, y solo sobre lo **aceptado**:
  `unidades aceptadas × precio neto × 1%`
- **Comisión del vendedor**: se calcula **una vez, cuando la operación termina** (completa o cerrada con saldo), sobre lo **recibido**, no sobre lo pedido.
- **Mes de la comisión**: el de la **recepción**, sin importar el plazo de pago (contado, 30, 60, 90 días).
- **La factura del proveedor no cambia la comisión**: se usa para controlar que coincida con lo recibido.

## 3. Casos

### C01 — Contado: dos cotizaciones, entrega total

1. **Comprador**: crear una solicitud de 100 unidades (por ejemplo "Bolsa de rafia 50x80").
   → Tiene un código de operación `ATAR-2026-NNNNNN`.
2. **Vendedor** cotiza neto $1.000, pago contado. **Proveedor Dos** cotiza neto $1.200.
   → El comprador ve $1.020 y $1.224.
3. **Comprador**: elegir la de $1.020, emitir la orden de compra con su propio número (ej. `OC-1234`) y fecha prometida.
   → La otra cotización queda rechazada.
   → La OC aparece como `ATAR-…-OC01`. El número del comprador se muestra aparte.
4. **Proveedor**: confirmar la orden. Después, en *Pedidos → (el pedido) → Entregas*, informar el despacho de las 100 unidades con número de remito.
   → La entrega aparece como `ATAR-…-OC01-E01`, "En camino".
5. **Comprador**: confirmar la recepción completa.
   → Avance 100%, operación completada.

**Comisiones:**
- ATAR: 100 × 1.000 × 1% = **$1.000**, en el mes de hoy.
- Vendedor: 100 × 1.000 × 1% = **$1.000**.

### C02 — 30 días: recibe 80 de 100 con el QR y después el saldo

1. Igual que C01 hasta la orden confirmada (neto $500, pago "30 días fecha factura").
2. **Proveedor**: despachar 80 unidades. Abrir el remito o el QR de la entrega.
3. Abrir el enlace del QR **sin iniciar sesión** (`/recepcion/<código>`).
   → Muestra la entrega sin pedir usuario.
   → Si no cargás nombre y DNI, no deja confirmar.
4. Confirmar 80 recibidas.
   → Avance 80%, "Entrega parcial", quedan 20 pendientes.
   → El enlace ya no se puede volver a usar.
5. **Proveedor**: despachar las 20 restantes. El **comprador** las confirma.
   → 100%, completa.

**Comisiones:**
- ATAR: dos comisiones, una por entrega. 80 × 500 × 1% = **$400** y 20 × 500 × 1% = **$100**. Las dos van en el mes en que se recibieron, no a 30 días.
- Vendedor: **nada** mientras estaba abierta. Al completarse, base 100 × 500 = $50.000 → **$500**.

### C03 — 60 días: llegan 80 de 100 y el comprador cierra con saldo

1. Orden confirmada (neto $800, "60 días"). El proveedor despacha 100.
2. **Comprador**: confirmar la recepción marcando **80 recibidas** ("con diferencias").
   → Estado "Recibida con diferencias", faltan 20, alerta de faltante.
3. **Comprador**: *Cerrar la orden con saldo pendiente* (motivo: "no necesito el saldo").
   → La operación queda completada.

**Comisiones:**
- ATAR: 80 × 800 × 1% = **$640**.
- Vendedor: sobre 80, no sobre 100. Base $64.000 → **$640**.

**Ojo:** solo el **comprador** puede cerrar con saldo. Si lo intenta el proveedor, le aparece "Solo el comprador puede cerrar la orden".

### C04 — 90 días: entrega rechazada y reenvío (sin vendedor)

1. El **proveedor (dueño)** cotiza directamente, sin vendedor: neto $300, "90 días". Orden confirmada.
2. Despacha 100. **Comprador**: rechazar la entrega (motivo: "Medidas equivocadas").
   → Las 100 vuelven al saldo pendiente.
   → No se genera comisión.
3. El proveedor reenvía 100 y el comprador las acepta.
   → Completa.

**Comisiones:**
- ATAR: solo por la entrega aceptada, 100 × 300 × 1% = **$300**.
- Vendedor: **ninguna**, porque no hubo vendedor.

### C05 — Factura del proveedor

Con una operación entregada (neto $1.000, 100 unidades):

1. **Proveedor**: subir la factura con los mismos precios de la orden y el código ATAR en la referencia.
   → Sin alertas.
2. Subir otra factura con **el mismo número**.
   → La rechaza: "factura duplicada".
3. Subir una factura con precio **10% más caro**, por más unidades de las recibidas y **sin** el código ATAR.
   → Aparecen las alertas:
   - "precio distinto al de la orden";
   - "facturado de más";
   - "sin referencia ATAR".
4. Revisar las comisiones.
   → **No cambian**: se calculan sobre lo recibido.

Las alertas se ven en el pedido y en *Admin → Operaciones*.

### C06 — Proveedor que no le paga a ATAR

Reglas:
- Liquidación vencida → recordatorio cada **7 días**.
- A los **15 días** → aviso a los administradores de ATAR.
- A los **30 días** → la empresa **no puede enviar cotizaciones nuevas** hasta pagar.

Prueba:
1. En *Admin → Facturación*, dejar una liquidación de QA Proveedor vencida hace más de 30 días.
   (La prueba automática la crea directo en la base.)
2. **Vendedor** o **proveedor**: intentar cotizar.
   → Mensaje: "Tu empresa tiene una liquidación de ATAR vencida hace más de 30 días… Podés pagarla desde Facturación."
3. Marcar la liquidación como pagada.
   → Vuelve a poder cotizar.

Las notificaciones de 7, 15 y 30 días salen con la tarea diaria de recordatorios. Están cubiertas por las pruebas unitarias, porque a mano habría que esperar los días.

### C07 — "Pedidos en proceso" en ATARIA

1. Dejar una orden **confirmada sin despachar**.
2. **Vendedor** (o proveedor): abrir ATARIA.
   → Aparece el botón **"Pedidos en proceso"** con un número.
   → Al tocarlo, lista el pedido con la etiqueta **"Falta despachar"** y el botón "Informar despacho →".
3. Despachar (remito enviado) y volver a ATARIA.
   → El pedido figura como **"Falta confirmación del cliente"** con el botón "Ver la entrega →".
4. **Comprador**: abrir ATARIA.
   → En el inicio aparece la entrega para confirmar.
5. También se le puede preguntar por voz o por escrito: "¿qué pedidos tengo en proceso?".

### C08 — Inicio de sesión con dos botones

1. Abrir la página principal sin sesión.
   → Hay **dos** opciones: **Cliente** y **Proveedor** ("Quiero vender, o soy vendedor de una empresa proveedora").
2. Entrar por Proveedor.
   → Aparece un recuadro para vendedores con el botón **"Ingresar como vendedor"**, que lleva al inicio de sesión.
3. Iniciar sesión con qa.vendedor@atar.test.
   → Entra a su panel de vendedor.

### C09 — Alta de empresa con CUIT (ARCA)

1. Registrar una empresa nueva y cargar un CUIT mal escrito (ej. 30-70000000-3).
   → Avisa que no es válido y no deja continuar.
2. Con un CUIT válido, se registra.
3. *Configuración → Datos para documentos*: si ATAR tiene cargado el certificado de ARCA, aparece **"Verificar con ARCA"**.
   → Completa la razón social, la condición frente al IVA y el domicilio fiscal.
   → Muestra "✓ Verificado con ARCA".
   - Si cambiás el CUIT, la marca de verificado se borra.

⚠️ **Hasta que ATAR tramite el certificado** (pasos en `docs/arca.md`), el botón no aparece. Solo se valida que el CUIT esté bien formado.

### C10 — Liquidación mensual y bonificación

1. *Admin → Facturación*: generar la liquidación del mes.
   → Incluye las comisiones de **todas las entregas recibidas en el mes**: las de C01–C05, si las hiciste este mes.
2. La bonificación arranca en **0%** y es editable. Si la cambiás, el total a pagar baja en ese porcentaje.

## 4. Puntos abiertos (para decidir con los socios)

- **Cliente que no le paga al proveedor**: hoy la comisión de ATAR se genera igual en el mes de la recepción. ATAR no se entera de si el cliente pagó. Si se quiere otra cosa (por ejemplo, anular la comisión ante un impago comprobado), hay que definirlo.
- **Factura electrónica**: hoy se usa como **control** (alertas de precio, cantidad, duplicada y referencia). No se lee automáticamente de ARCA. La comisión sigue siendo sobre la recepción, como se decidió.
- **Verificación con ARCA**: implementada; falta que ATAR saque el certificado (`docs/arca.md`). Los otros países (SAT, SII, DIAN, SUNAT, etc.) están pendientes.
- **Uso de la bonificación**: está el porcentaje editable. Falta definir cuándo y a quién se le aplica.

## 5. Prueba automática

Recorre C01–C07 contra la API, con las cuentas QA. Crea las cuentas si no existen.

```bash
cd apps/api
node scripts/qa-flujos.js --api=http://localhost:4000/api     # correr
node scripts/qa-flujos.js --limpiar                           # borrar solo los datos de las empresas QA
```

El resultado queda en `apps/api/scripts/qa-flujos.resultado.json`.

**Última corrida (22/12/2026): 7/7 casos OK, 44 verificaciones.**

Pruebas unitarias relacionadas:
- `npx jest src/billing` — deuda, recordatorios, bloqueo, liquidaciones;
- `npx jest src/arca` — CUIT y lectura de ARCA;
- `npx jest src/assistant` — ATARIA.
