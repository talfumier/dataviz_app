import ExcelJS from 'exceljs'

const REQUIRED_COLUMNS = [
  'ID',
  'Adresse',
  'CodePostal',
  'Commune',
  'Latitude',
  'Longitude',
  'ScoreGeo',
  'StatutGeo',
  'Type',
  'SurfaceH',
  'TypeProp',
]
// Convertir la valeur d'une cellule Excel
function cellValue(cell) {
  const value = cell.value

  if (value === null || value === undefined) return ''

  if (typeof value === 'object') {
    if ('result' in value) return value.result ?? ''
    if ('text' in value) return value.text ?? ''
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('')
    }
  }

  return value
}
// Convertir une valeur en nombre (ou null)
function toNumber(value) {
  if (value === null || value === undefined) return null

  const text = String(value).trim().replace(',', '.')
  if (!text) return null

  const number = Number(text)
  return Number.isFinite(number) ? number : null
}
// Vérifier une paire de coordonnées
export function hasValidCoordinates(poi) {
  return (
    poi.latitude !== null &&
    poi.longitude !== null &&
    Number.isFinite(poi.latitude) &&
    Number.isFinite(poi.longitude) &&
    poi.latitude >= -90 &&
    poi.latitude <= 90 &&
    poi.longitude >= -180 &&
    poi.longitude <= 180
  )
}
export function getDateSuffix() {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`
}
// Fonctions de normalisation des noms de colonnes
const COLUMN_ALIASES = {
  ID: ['ID', 'ID logement', 'Identifiant', 'N°', 'Numéro'],
  Adresse: ['Rue', 'Adresse', 'Adresse logement'],
  CodePostal: ['CodePostal', 'Code postal', 'CP'],
  Commune: ['Commune', 'Ville'],
  Latitude: ['Latitude', 'Lat'],
  Longitude: ['Longitude', 'Lon', 'Lng'],
  ScoreGeo: ['ScoreGeo', 'Score géocodage'],
  StatutGeo: ['StatutGeo', 'Statut géocodage'],
  Type: ['Type', 'Type logement'],
  SurfaceH: ['SurfaceH', 'Surface habitable', 'Surface habit'],
  TypeProp: ['TypeProp', 'Type de propriétaire'],
}
function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s_-]/g, '')
}
function normalizeColumns(worksheet) {
  const headerRow = worksheet.getRow(1)
  const existingColumns = new Map()
  // Identifier les colonnes existantes
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const name = normalizeName(cell.value)
    if (name) {
      existingColumns.set(name, colNumber)
    }
  })
  // Renommer ou ajouter les colonnes attendues
  for (const [targetName, aliases] of Object.entries(COLUMN_ALIASES)) {
    const existingAlias = aliases.find((alias) => existingColumns.has(normalizeName(alias)))
    if (existingAlias) {
      const colNumber = existingColumns.get(normalizeName(existingAlias))
      // Renommer sans modifier les données
      headerRow.getCell(colNumber).value = targetName
    } else {
      // Ajouter une nouvelle colonne à la fin
      const newColNumber = headerRow.cellCount + 1
      headerRow.getCell(newColNumber).value = targetName
      existingColumns.set(normalizeName(targetName), newColNumber)
    }
  }
  headerRow.commit()
}
// 1. Lecture du fichier Excel
export async function readExcel(file) {
  if (!file?.name?.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Le fichier doit être au format .xlsx')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Fichier trop volumineux (maximum 5 Mo)')
  }
  const workbook = new ExcelJS.Workbook()
  const buffer = await file.arrayBuffer()
  await workbook.xlsx.load(buffer)
  const worksheet = workbook.worksheets[0]
  if (!worksheet) {
    throw new Error('Aucune feuille Excel trouvée')
  }
  normalizeColumns(worksheet)
  // Associer les noms des colonnes à leurs numéros
  const columns = {}
  worksheet.getRow(1).eachCell((cell, index) => {
    const name = String(cellValue(cell)).trim().toLowerCase()
    if (name) columns[name] = index
  })
  // Vérifier les colonnes nécessaires
  for (const name of REQUIRED_COLUMNS) {
    if (!columns[name.toLowerCase()]) {
      throw new Error(`Colonne Excel manquante : ${name}`)
    }
  }
  // Lire une cellule en utilisant son en-tête
  function getValue(row, name) {
    const index = columns[name.toLowerCase()]
    return index ? cellValue(row.getCell(index)) : ''
  }
  const pois = []
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const id = String(getValue(row, 'ID')).trim()
    if (!id) return
    const poi = {
      rowNumber,
      id,
      adresse: String(getValue(row, 'Adresse')).trim(),
      codePostal: String(getValue(row, 'CodePostal')).trim(),
      commune: String(getValue(row, 'Commune')).trim(),
      latitude: toNumber(getValue(row, 'Latitude')),
      longitude: toNumber(getValue(row, 'Longitude')),
      scoreGeo: toNumber(getValue(row, 'ScoreGeo')),
      statutGeo: String(getValue(row, 'StatutGeo')).trim(),
      type: String(getValue(row, 'Type')).trim(),
      surfaceH: toNumber(getValue(row, 'SurfaceH')),
      typeProp: String(getValue(row, 'TypeProp')).trim(),
    }
    pois.push(poi)
  })
  return {
    workbook,
    worksheet,
    columns,
    pois,
  }
}
// 2. Mise à jour des cellules après géocodage
export function updateExcel(data, pois) {
  const { worksheet, columns } = data
  function setValue(rowNumber, columnName, value) {
    const index = columns[columnName.toLowerCase()]
    if (!index) {
      throw new Error(`Colonne introuvable : ${columnName}`)
    }
    worksheet.getRow(rowNumber).getCell(index).value = value ?? null
  }
  for (const poi of pois) {
    if (!Number.isInteger(poi.rowNumber) || poi.rowNumber < 2) {
      throw new Error('Numéro de ligne Excel invalide')
    }
    // Ne pas effacer les coordonnées existantes
    // en cas d'échec du géocodage.
    if (hasValidCoordinates(poi)) {
      setValue(poi.rowNumber, 'Latitude', poi.latitude)
      setValue(poi.rowNumber, 'Longitude', poi.longitude)
    }
    if (poi.scoreGeo !== null && poi.scoreGeo !== undefined) {
      setValue(poi.rowNumber, 'ScoreGeo', poi.scoreGeo)
    }
    if (poi.statutGeo) {
      setValue(poi.rowNumber, 'StatutGeo', poi.statutGeo)
    }
  }
  return data
}
// 3. Générer un nouveau fichier Excel
export async function generateExcel(data) {
  return await data.workbook.xlsx.writeBuffer()
}
