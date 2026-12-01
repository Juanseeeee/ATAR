import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Localidades de Argentina con su centroide, de la API Georef del Gobierno
 * (apis.datos.gob.ar/georef, "localidades-censales"). Se guardan en un JSON
 * compacto: [id, nombre, departamento, provincia, lat, lon].
 *
 * Sirven para que comprador y proveedor elijan su ubicacion de una lista (y no
 * texto libre) y asi poder ordenar proveedores por distancia.
 */

export type Locality = {
  id: string;
  name: string;
  department: string;
  province: string;
  latitude: number;
  longitude: number;
};

type RawLocality = [string, string, string, string, number, number];

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Abreviaturas y apodos comunes que la gente usa al decir donde esta. */
const ALIASES: Record<string, string> = {
  caba: 'ciudad autonoma de buenos aires',
  'capital federal': 'ciudad autonoma de buenos aires',
  'buenos aires capital': 'ciudad autonoma de buenos aires',
  mdq: 'mar del plata',
  'bs as': 'buenos aires',
  bsas: 'buenos aires',
  pba: 'buenos aires',
};

let cache: {
  list: Locality[];
  byId: Map<string, Locality>;
  keys: { name: string; province: string }[];
} | null = null;

function load() {
  if (cache) return cache;
  const raw = JSON.parse(
    readFileSync(join(__dirname, 'ar-localities.json'), 'utf8'),
  ) as RawLocality[];
  const list = raw.map(
    ([id, name, department, province, latitude, longitude]) => ({
      id,
      name,
      department,
      province,
      latitude,
      longitude,
    }),
  );
  cache = {
    list,
    byId: new Map(list.map((locality) => [locality.id, locality])),
    keys: list.map((locality) => ({
      name: normalize(locality.name),
      province: normalize(locality.province),
    })),
  };
  return cache;
}

function alias(value: string) {
  return ALIASES[value] ?? value;
}

@Injectable()
export class LocationsService {
  findById(id: string): Locality | null {
    return load().byId.get(id) ?? null;
  }

  /**
   * Busca por nombre. Acepta "Balcarce", "balcarce buenos aires" o
   * "Balcarce, Buenos Aires" (lo que va despues de la coma filtra provincia).
   */
  search(query: string, limit = 12): Locality[] {
    const { list, keys } = load();
    const [placePart, ...rest] = query.split(',');
    const place = alias(normalize(placePart ?? ''));
    const provinceHint = alias(normalize(rest.join(' ')));
    if (place.length < 2) return [];

    const scored: { locality: Locality; score: number }[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const key = keys[i];
      let score = 0;
      if (key.name === place) score = 100;
      else if (key.name.startsWith(`${place} `) || key.name.startsWith(place))
        score = 60;
      else if (` ${key.name} `.includes(` ${place} `)) score = 40;
      else if (key.name.includes(place)) score = 20;
      else if (place.startsWith(`${key.name} `) && key.name.length >= 4) {
        // "balcarce buenos aires" sin coma: el nombre esta al principio y lo
        // que sigue puede ser la provincia.
        const tail = place.slice(key.name.length).trim();
        if (key.province.includes(tail) || tail.includes(key.province))
          score = 90;
      }
      if (!score) continue;
      if (provinceHint) {
        if (
          key.province.includes(provinceHint) ||
          provinceHint.includes(key.province)
        )
          score += 30;
        else score -= 30;
      }
      // Cabecera de partido/departamento ("Balcarce" en el partido Balcarce)
      // antes que un paraje con el mismo nombre.
      if (normalize(list[i].department) === key.name) score += 5;
      scored.push({ locality: list[i], score });
    }

    return scored
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.locality.name.length - b.locality.name.length ||
          a.locality.name.localeCompare(b.locality.name, 'es'),
      )
      .slice(0, limit)
      .map((entry) => entry.locality);
  }

  /** La mejor coincidencia, solo si es razonablemente clara. */
  resolve(query: string): Locality | null {
    return this.search(query, 1)[0] ?? null;
  }
}

/** Distancia en km entre dos puntos (formula de haversine). */
export function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
