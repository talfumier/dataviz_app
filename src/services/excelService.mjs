import ExcelJS from 'exceljs'

const REQUIRED_COLUMNS = {
  300: [
    'ID',
    'IDFamille',
    'NomFamille',
    'TelFamille',
    'Adresse',
    'Adresse2',
    'Etage',
    'CodePostal',
    'Commune',
    'StatutLoc',
    'Latitude',
    'Longitude',
    'ScoreGeo',
    'StatutGeo',
    'Type',
    'SurfaceH',
    'TypeProp',
  ],
  400: ['ID', 'IDFamille'],
}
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
export function getDateSuffix(ts) {
  console.log(ts)
  return new Date(ts * 1000).toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
  })
}
// Fonctions de normalisation des noms de colonnes
const COLUMN_ALIASES = {
  ID: ['ID', 'ID logement', 'Identifiant', 'N°', 'Numéro'],
  Adresse: ['Rue', 'Adresse', 'Adresse logement'],
  Adresse2: ['Complément', 'Complément adresse'],
  Etage: ['Etage'],
  CodePostal: ['CodePostal', 'Code postal', 'CP'],
  Commune: ['Commune', 'Ville'],
  StatutLoc: ['StatutLoc', 'Etat de la location'],
  IDFamille: ['IDFamille', 'N° de famille'],
  NomFamille: ['NomFamille', 'Nom famille'],
  TelFamille: ['TelFamille', 'Téléphone', 'Telephone'],
  Latitude: ['Latitude', 'Lat'],
  Longitude: ['Longitude', 'Lon', 'Lng'],
  ScoreGeo: ['ScoreGeo', 'Score géocodage'],
  StatutGeo: ['StatutGeo', 'Statut géocodage'],
  Type: ['Type', 'Type logement'],
  SurfaceH: ['SurfaceH', 'Surf. habit.', 'Surface habitable', 'Surface habit'],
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
export async function readExcel(file, cs) {
  if (!file?.name?.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Le fichier doit être au format .xlsx')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Fichier trop volumineux (maximum 5 Mo)')
  }
  const source_ts = Number(file.name.split('_')[3].replace('.xlsx', ''))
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
  for (const name of REQUIRED_COLUMNS[cs]) {
    if (!columns[name.toLowerCase()]) {
      throw new Error(`Colonne Excel manquante : ${name}`)
    }
  }
  // Lire une cellule en utilisant son en-tête
  function getValue(row, name) {
    const index = columns[name.toLowerCase()]
    return index ? cellValue(row.getCell(index)) : ''
  }
  const data = []
  let record = null
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return
    const id = String(getValue(row, 'ID')).trim()
    if (!id) return
    switch (cs) {
      case 300:
        record = {
          rowNumber,
          id,
          nom_famille: String(getValue(row, 'NomFamille')).trim(),
          tel_famille: String(getValue(row, 'TelFamille')).trim(),
          adresse: String(getValue(row, 'Adresse')).trim(),
          adresse2: String(getValue(row, 'Adresse2')).trim(),
          etage: String(getValue(row, 'Etage')).trim(),
          codePostal: String(getValue(row, 'CodePostal')).trim(),
          commune: String(getValue(row, 'Commune')).trim(),
          statut_loc: String(getValue(row, 'StatutLoc')).trim(),
          latitude: toNumber(getValue(row, 'Latitude')),
          longitude: toNumber(getValue(row, 'Longitude')),
          scoreGeo: toNumber(getValue(row, 'ScoreGeo')),
          statutGeo: String(getValue(row, 'StatutGeo')).trim(),
          type: String(getValue(row, 'Type')).trim(),
          surfaceH: toNumber(getValue(row, 'SurfaceH')),
          typeProp: String(getValue(row, 'TypeProp')).trim(),
        }
        break
      case 400:
        record = {
          rowNumber,
          id,
          id_famille: String(getValue(row, 'IDFamille')).trim(),
        }
    }
    data.push(record)
  })
  return {
    workbook,
    worksheet,
    columns,
    data,
    source_ts,
  }
}
// 2. Mise à jour des cellules et suppression colonnes inutiles après géocodage
function removeExtraColumns(data) {
  const { worksheet, columns } = data
  const required = new Set(REQUIRED_COLUMNS[300].map((name) => name.trim().toLowerCase()))
  // Supprimer les colonnes inutiles de droite à gauche
  for (let i = worksheet.columnCount; i >= 1; i--) {
    const header = worksheet.getCell(1, i).text.trim().toLowerCase()
    if (!required.has(header)) {
      worksheet.spliceColumns(i, 1)
    }
  }
  // Vider l'objet columns
  for (const key of Object.keys(columns)) {
    delete columns[key]
  }
  // Reconstruire columns avec les nouveaux indices
  for (let i = 1; i <= worksheet.columnCount; i++) {
    const header = worksheet.getCell(1, i).text.trim().toLowerCase()
    if (header) {
      columns[header] = i
    }
  }
}
export function updateExcel(data, pois) {
  removeExtraColumns(data)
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
    if (poi.id_famille) {
      setValue(poi.rowNumber, 'IDFamille', poi.id_famille)
    }
  }
  return data
}
// 3. Générer un nouveau fichier Excel
export async function generateExcel(data) {
  return await data.workbook.xlsx.writeBuffer()
}
