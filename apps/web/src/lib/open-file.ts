/**
 * Abrir y descargar archivos generados en el navegador (PDF de documentos,
 * adjuntos del chat).
 *
 * Se usan URLs `blob:` y no `data:`: Safari en iPhone y Chrome en Android
 * bloquean abrir o descargar un `data:` largo, y así en el celular "no se
 * veía nada". Además, en iOS una pestaña nueva solo se puede abrir dentro del
 * mismo click: si el archivo se baja de la API, abrí antes la pestaña con
 * `prepareFileWindow()` y pasala a `openBlob`.
 */

const VIEWABLE = /^(application\/pdf|image\/|text\/plain)/;

export function base64ToBlob(base64: string, mimeType: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

/** Abre una pestaña vacía con "Preparando…" (tiene que llamarse en el click). */
export function prepareFileWindow(label = 'Preparando el documento…') {
  if (typeof window === 'undefined') return null;
  const target = window.open('', '_blank');
  if (target) {
    try {
      target.document.title = label;
      target.document.body.style.cssText =
        'font-family:system-ui,sans-serif;color:#475569;display:flex;align-items:center;justify-content:center;height:100vh;margin:0';
      target.document.body.textContent = label;
    } catch {
      // Algunos navegadores no dejan escribir en la pestaña: no importa.
    }
  }
  return target;
}

function downloadWithAnchor(url: string, fileName: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * Muestra el archivo: PDF e imágenes se abren en el visor del navegador (en el
 * celular, el visor nativo, desde donde se comparte o guarda); el resto se
 * descarga.
 */
export function openBlob(blob: Blob, fileName: string, target?: Window | null) {
  const url = URL.createObjectURL(blob);
  const viewable = VIEWABLE.test(blob.type);
  if (viewable) {
    if (target && !target.closed) {
      target.location.href = url;
    } else {
      const opened = window.open(url, '_blank');
      if (!opened) downloadWithAnchor(url, fileName);
    }
  } else {
    target?.close();
    downloadWithAnchor(url, fileName);
  }
  // La pestaña ya cargó el archivo; liberar la memoria un rato después.
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
}
