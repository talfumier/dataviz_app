import { nf_isAuthenticated, nf_isSameOrigin } from '../lib/nf_utilities.mjs'
import Papa from 'papaparse'
import { sql } from '../lib/nf_database.mjs'

const MAX_SIZE = 1024 * 1024
const MAX_POIS = 5000

export default async function handler(request) {
  if (!nf_isSameOrigin(request)) {
    return new Response('Origine non autorisée', {
      status: 403,
    })
  }
  const valid = nf_isAuthenticated(request)
  if (!valid.authenticated || valid.role !== 'admin') {
    return new Response('Session absente ou expirée', {
      status: 401,
    })
  }
  if (request.method !== 'POST') {
    return new Response('Méthode non autorisée', {
      status: 405,
    })
  }
  const type = request.headers.get('content-type') || ''
  if (!type.startsWith('text/csv')) {
    return new Response('Format CSV attendu', {
      status: 415,
    })
  }
  const source_ts = new URL(request.url).searchParams.get('source')
  try {
    const csv = await request.text()
    if (new TextEncoder().encode(csv).length > MAX_SIZE) {
      return new Response('CSV trop volumineux', {
        status: 413,
      })
    }
    const parsed = Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
    })
    const required = [
      'ID',
      'Adresse',
      'Adresse2',
      'Etage',
      'CodePostal',
      'Commune',
      'StatutLoc',
      'IDFamille',
      'NomFamille',
      'TelFamille',
      'Latitude',
      'Longitude',
      'Type',
      'SurfaceH',
      'TypeProp',
      'ScoreGeo',
      'StatutGeo',
    ]
    const fields = parsed.meta.fields ?? []
    if (
      parsed.errors.length > 0 ||
      parsed.data.length === 0 ||
      parsed.data.length > MAX_POIS ||
      !required.every((name) => fields.includes(name))
    ) {
      return new Response('Structure CSV invalide', {
        status: 400,
      })
    }
    const valid = parsed.data.every((poi) => {
      const lat = Number(poi.Latitude)
      const lon = Number(poi.Longitude)
      const score = Number(poi.ScoreGeo)
      const surfaceText = poi.SurfaceH?.trim() ?? ''
      const surface = Number(surfaceText.replace(',', '.'))
      const surfaceValid = surfaceText === '' || (Number.isFinite(surface) && surface >= 0)
      return (
        typeof poi.ID === 'string' &&
        poi.ID.trim().length > 0 &&
        poi.ID.length <= 200 &&
        typeof poi.Adresse === 'string' &&
        typeof poi.Adresse2 === 'string' &&
        typeof poi.Etage === 'string' &&
        typeof poi.CodePostal === 'string' &&
        typeof poi.Commune === 'string' &&
        typeof poi.IDFamille === 'string' &&
        typeof poi.NomFamille === 'string' &&
        typeof poi.TelFamille === 'string' &&
        typeof poi.StatutGeo === 'string' &&
        poi.Latitude?.trim() &&
        poi.Longitude?.trim() &&
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= -90 &&
        lat <= 90 &&
        lon >= -180 &&
        lon <= 180 &&
        surfaceValid &&
        Number.isFinite(score)
      )
    })
    if (!valid) {
      return new Response('Données POI invalides', {
        status: 400,
      })
    }
    // Publier la nouvelle version du csv dans PostgreSQL
    const rows = parsed.data.map((poi) => ({
      ...poi,
      ID: poi.ID.trim(),
      IDFamille: normalizeValue(poi.IDFamille),
      NomFamille: normalizeValue(poi.NomFamille),
      TelFamille: normalizeValue(poi.TelFamille),
      Latitude: Number(poi.Latitude),
      Longitude: Number(poi.Longitude),
      SurfaceH:
        normalizeValue(poi.SurfaceH) === null ? null : Number(poi.SurfaceH.replace(',', '.')),
      ScoreGeo:
        normalizeValue(poi.ScoreGeo) === null ? null : Number(poi.ScoreGeo.replace(',', '.')),
      StatutGeo: normalizeValue(poi.StatutGeo),
    }))
    const jsonData = JSON.stringify(rows)
    await sql.transaction([
      // 1. Remplacement de la table de staging timport_pois
      sql`TRUNCATE TABLE public.timport_pois`,
      sql`
        INSERT INTO public.timport_pois (
          "ID", "Adresse", "Adresse2", "Etage",
          "CodePostal", "Commune", "StatutLoc",
          "Latitude", "Longitude", "Type",
          "SurfaceH", "TypeProp", "IDFamille",
          "NomFamille", "TelFamille",
          "ScoreGeo", "StatutGeo"
        )
        SELECT
          "ID", "Adresse", "Adresse2", "Etage",
          "CodePostal", "Commune", "StatutLoc",
          "Latitude", "Longitude", "Type",
          "SurfaceH", "TypeProp", "IDFamille",
          "NomFamille", "TelFamille",
          "ScoreGeo", "StatutGeo"
        FROM jsonb_populate_recordset(
          NULL::public.timport_pois,
          ${jsonData}::jsonb
        )`,
      // 2. UPSERT des logements (mise à jour incrémentale)
      sql`  
      INSERT INTO public.tlogement (
        "idLogement",
        adresse,
        adresse2,
        etage,
        codepostal,
        commune,
        statutloc,
        latitude,
        longitude,
        type,
        surfaceh,
        typeprop
      )
      SELECT
          TRIM("ID"),
          "Adresse",
          "Adresse2",
          "Etage",
          "CodePostal",
          "Commune",
          "StatutLoc",
          "Latitude"::DOUBLE PRECISION,
          "Longitude"::DOUBLE PRECISION,
          "Type",
          "SurfaceH"::NUMERIC,
          "TypeProp"
      FROM public.timport_pois
      ON CONFLICT ("idLogement")
      DO UPDATE SET
          adresse = EXCLUDED.adresse,
          adresse2 = EXCLUDED.adresse2,
          etage = EXCLUDED.etage,
          codepostal = EXCLUDED.codepostal,
          commune = EXCLUDED.commune,
          statutloc = EXCLUDED.statutloc,
          latitude = EXCLUDED.latitude,
          longitude = EXCLUDED.longitude,
          type = EXCLUDED.type,
          surfaceh = EXCLUDED.surfaceh,
          typeprop = EXCLUDED.typeprop;`,
      // ...
      // 3. Identification des sorties du parc
      sql`
        UPDATE public.tlogement AS l
        SET
          statutloc = 'Sorti du parc',
          date_sortie_parc = NOW()
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.timport_pois AS i
          WHERE TRIM(i."ID") = l."idLogement"
        )
        AND l.statutloc IS DISTINCT FROM 'Sorti du parc'
        AND LEFT(l."idLogement", 4) <> 'MIG_'
      `,
      // 4. Suppression des anciennes associations
      sql`DELETE FROM public.tlogement_famille`,
      // 5. Suppression des anciennes familles
      sql`DELETE FROM public.tfamille`,
      // 6. Insertion des nouvelles familles
      sql`
        INSERT INTO public.tfamille (
            "idFamille",
            nomfamille,
            telephone
        )
        SELECT DISTINCT
            TRIM(f.id_famille),
            i."NomFamille",
            i."TelFamille"
        FROM public.timport_pois AS i
        CROSS JOIN LATERAL
            unnest(string_to_array(i."IDFamille", ',')) AS f(id_famille)
        WHERE UPPER(TRIM(f.id_famille)) NOT IN ('NIL', '');`,
      // 7. Insertion idLogement, idFamille dans tlogement_famille
      sql`
        INSERT INTO public.tlogement_famille (
            "idLogement",
            "idFamille"
        )
        SELECT DISTINCT
            TRIM(i."ID"),
            TRIM(f.id_famille)
        FROM public.timport_pois AS i
        CROSS JOIN LATERAL
            unnest(string_to_array(i."IDFamille", ',')) AS f(id_famille)
        WHERE UPPER(TRIM(f.id_famille)) NOT IN ('NIL', '');`,
      // 8. Insertion date des données source dans tmaj
      sql`
        INSERT INTO public.tmaj ("date_source")
        VALUES (TO_TIMESTAMP(${source_ts}));`,
    ])
    return Response.json({
      success: true,
      countPOI: parsed.data.length,
    })
  } catch (error) {
    console.error('Erreur de publication :', error)
    return new Response('Erreur du serveur', {
      status: 500,
    })
  }
}
function normalizeValue(value) {
  const text = value?.trim() ?? ''

  return text === '' || text.toUpperCase() === 'NIL' ? null : text
}
