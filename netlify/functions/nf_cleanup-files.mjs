import { sql } from '../lib/nf_database.mjs'
import { cloudinary, cloudinaryFolder } from '../lib/nf_cloudinary.mjs'
// CONFIGURATION
const DRY_RUN = false
const MIN_AGE = 24 * 60 * 60 * 1000
const RESOURCE_TYPES = ['image', 'raw', 'video']
export const config = {
  schedule: '0 2 1 * *',
}
export default async () => {
  try {
    console.log('========== NETTOYAGE DES FICHIERS ==========')
    console.log('Mode simulation :', DRY_RUN)
    // VERIFICATION DE L'ENVIRONNEMENT
    const [{ database }] = await sql`
      SELECT current_database() AS database
    `
    if (!['dataviz_dev', 'dataviz_prod'].includes(database) || database !== cloudinaryFolder) {
      throw new Error('Incohérence de configuration PostgreSQL / Cloudinary')
    }
    console.log('Base PostgreSQL :', database)
    console.log('Dossier Cloudinary :', cloudinaryFolder)
    const prefix = `${cloudinaryFolder}/`
    const cutoff = Date.now() - MIN_AGE
    const cutoffDate = new Date(cutoff).toISOString()
    // RECHERCHE DES FICHIERS ORPHELINS DANS POSTGRESQL
    const orphanFiles = await sql`
      SELECT
        f."idFichier",
        f.public_id,
        f.resource_type
      FROM public.tfichier f
      WHERE f.date_creation < ${cutoffDate}::timestamptz
        AND NOT EXISTS (
          SELECT 1
          FROM public.ttache t
          WHERE f."idFichier" IN (
            t."idFichier_pb1",
            t."idFichier_pb2",
            t."idFichier_res1",
            t."idFichier_res2"
          )
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.tfichetvx ft
          WHERE f."idFichier" IN (
            ft."idFichier1",
            ft."idFichier2"
          )
        )
    `
    console.log('Fichiers PostgreSQL orphelins :', orphanFiles.length)
    let deletedDatabase = 0
    // SUPPRESSION DES FICHIERS ORPHELINS DANS POSTGRESQL
    if (!DRY_RUN) {
      const deleted = await sql`
        DELETE FROM public.tfichier f
        WHERE f.date_creation < ${cutoffDate}::timestamptz
          AND NOT EXISTS (
            SELECT 1
            FROM public.ttache t
            WHERE f."idFichier" IN (
              t."idFichier_pb1",
              t."idFichier_pb2",
              t."idFichier_res1",
              t."idFichier_res2"
            )
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.tfichetvx ft
            WHERE f."idFichier" IN (
              ft."idFichier1",
              ft."idFichier2"
            )
          )
        RETURNING f."idFichier"
      `
      deletedDatabase = deleted.length
    }
    // RECUPERATION DES FICHIERS CONSERVES DANS POSTGRESQL
    const databaseFiles = await sql`
      SELECT "idFichier", public_id, resource_type
      FROM public.tfichier
    `
    // EN MODE SIMULATION, EXCLUSION VIRTUELLE DES ORPHELINS
    const orphanIds = new Set(DRY_RUN ? orphanFiles.map((f) => f.idFichier) : [])
    const validFiles = new Set(
      databaseFiles
        .filter((f) => !orphanIds.has(f.idFichier))
        .map((f) => `${f.resource_type}:${f.public_id}`),
    )
    console.log('Fichiers PostgreSQL conservés :', validFiles.size)
    // RECHERCHE DES FICHIERS ORPHELINS DANS CLOUDINARY
    const orphanAssets = []
    for (const resourceType of RESOURCE_TYPES) {
      let nextCursor = null
      do {
        const result = await cloudinary.api.resources({
          resource_type: resourceType,
          type: 'authenticated',
          prefix,
          max_results: 500,
          ...(nextCursor ? { next_cursor: nextCursor } : {}),
        })
        for (const asset of result.resources) {
          const key = `${resourceType}:${asset.public_id}`
          const createdAt = Date.parse(asset.created_at)
          if (
            asset.public_id.startsWith(prefix) &&
            Number.isFinite(createdAt) &&
            createdAt < cutoff &&
            !validFiles.has(key)
          ) {
            orphanAssets.push({
              public_id: asset.public_id,
              resource_type: resourceType,
            })
          }
        }
        nextCursor = result.next_cursor || null
      } while (nextCursor)
    }
    console.log('Fichiers Cloudinary orphelins :', orphanAssets.length)
    // SUPPRESSION DES FICHIERS ORPHELINS DANS CLOUDINARY
    let deletedCloudinary = 0
    let errorsCloudinary = 0
    for (const asset of orphanAssets) {
      if (DRY_RUN) {
        console.log('Suppression simulée :', asset.public_id)
        continue
      }
      // Dernière vérification avant suppression
      const [existingFile] = await sql`
        SELECT "idFichier"
        FROM public.tfichier
        WHERE public_id = ${asset.public_id}
          AND resource_type = ${asset.resource_type}
      `
      if (existingFile) continue
      try {
        const result = await cloudinary.uploader.destroy(asset.public_id, {
          resource_type: asset.resource_type,
          type: 'authenticated',
          invalidate: true,
        })
        if (['ok', 'not found'].includes(result.result)) {
          deletedCloudinary++
        } else {
          errorsCloudinary++
        }
      } catch {
        errorsCloudinary++
      }
    }
    // BILAN DU NETTOYAGE
    const summary = {
      dryRun: DRY_RUN,
      database,
      cloudinaryFolder,
      orphanDatabase: orphanFiles.length,
      orphanCloudinary: orphanAssets.length,
      deletedDatabase,
      deletedCloudinary,
      errorsCloudinary,
    }
    console.log('Bilan du nettoyage :', summary)
    console.log('========== FIN DU NETTOYAGE ==========')
    return Response.json(summary)
  } catch (error) {
    console.error('Erreur nettoyage fichiers', error.code ?? error.http_code ?? error.name)
    return new Response('Erreur nettoyage fichiers', {
      status: 500,
    })
  }
}
