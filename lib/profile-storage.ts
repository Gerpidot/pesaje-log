export type Sex = 'female' | 'male' | 'unspecified'
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high' | 'very-high'

export type UserProfile = {
  id: string
  name: string
  heightCm: number | null
  age: number | null
  sex: Sex
  activityLevel: ActivityLevel | null
  targetWeight: number | null
  createdAt: string
}

export type Entry = {
  id: string
  weight: number
  unit: 'kg' | 'lb'
  createdAt: string
  source: 'Bluetooth' | 'Manual'
  profileId: string
}

export type AppData = {
  profiles: UserProfile[]
  entries: Entry[]
  activeProfileId: string
}

const LEGACY_ENTRIES_KEY = 'pesada-historial-v1'
const LEGACY_PROFILE_KEY = 'peso-perfil-unico-v1'
const PROFILES_KEY = 'peso-perfiles-v2'
const ENTRIES_KEY = 'pesada-historial-v2'
const ACTIVE_PROFILE_KEY = 'peso-perfil-activo-v2'
const MIGRATION_KEY = 'peso-migracion-v2-completa'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const validSex = (value: unknown): value is Sex => value === 'female' || value === 'male' || value === 'unspecified'
const validActivity = (value: unknown): value is ActivityLevel => value === 'sedentary' || value === 'light' || value === 'moderate' || value === 'high' || value === 'very-high'
const optionalNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null

function normalizeProfile(value: unknown): UserProfile | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null
  return {
    id: value.id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim().slice(0, 60) : 'Mi perfil',
    heightCm: optionalNumber(value.heightCm),
    age: typeof value.age === 'number' && Number.isInteger(value.age) ? value.age : null,
    sex: validSex(value.sex) ? value.sex : 'unspecified',
    activityLevel: validActivity(value.activityLevel) ? value.activityLevel : null,
    targetWeight: optionalNumber(value.targetWeight),
    createdAt: typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt)) ? value.createdAt : new Date().toISOString(),
  }
}

function normalizeEntry(value: unknown): Omit<Entry, 'profileId'> & { profileId?: string } | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.weight !== 'number' || !Number.isFinite(value.weight) || (value.unit !== 'kg' && value.unit !== 'lb') || typeof value.createdAt !== 'string' || (value.source !== 'Bluetooth' && value.source !== 'Manual')) return null
  return { id: value.id, weight: value.weight, unit: value.unit, createdAt: value.createdAt, source: value.source, ...(typeof value.profileId === 'string' ? { profileId: value.profileId } : {}) }
}

function parseArray<T>(raw: string | null, normalize: (value: unknown) => T | null): T[] | null {
  if (raw === null) return null
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('El formato local guardado no es válido.')
  const normalized = parsed.map(normalize)
  if (normalized.some((item) => item === null)) throw new Error('Hay datos locales con un formato desconocido; se conservaron sin cambios para evitar pérdidas.')
  return normalized as T[]
}

function createLegacyProfile(storage: Storage): UserProfile {
  let legacy: Record<string, unknown> = {}
  const raw = storage.getItem(LEGACY_PROFILE_KEY)
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (isRecord(parsed)) legacy = parsed
    } catch {
      throw new Error('No se pudo leer el perfil anterior. Los datos originales siguen intactos.')
    }
  }
  return {
    id: crypto.randomUUID(),
    name: typeof legacy.name === 'string' && legacy.name.trim() ? legacy.name.trim().slice(0, 60) : 'Mi perfil',
    heightCm: optionalNumber(legacy.heightCm),
    age: typeof legacy.age === 'number' && Number.isInteger(legacy.age) ? legacy.age : null,
    sex: validSex(legacy.sex) ? legacy.sex : 'unspecified',
    activityLevel: null,
    targetWeight: null,
    createdAt: new Date().toISOString(),
  }
}

function readCurrentData(storage: Storage): AppData | null {
  const rawProfiles = storage.getItem(PROFILES_KEY)
  const rawEntries = storage.getItem(ENTRIES_KEY)
  const rawActive = storage.getItem(ACTIVE_PROFILE_KEY)
  if (rawProfiles === null || rawEntries === null || rawActive === null) return null

  const profiles = parseArray(rawProfiles, normalizeProfile)
  const entries = parseArray(rawEntries, normalizeEntry)
  if (!profiles || !entries || profiles.length === 0) throw new Error('Los datos de perfiles v2 están incompletos o dañados.')
  const profileIds = new Set(profiles.map((profile) => profile.id))
  const validEntries = entries.filter((entry): entry is Entry => Boolean(entry.profileId && profileIds.has(entry.profileId)))
  const activeProfileId = profileIds.has(rawActive) ? rawActive : profiles[0].id
  return { profiles, entries: validEntries, activeProfileId }
}

function persistAndVerify(storage: Storage, data: AppData) {
  const keys = [PROFILES_KEY, ENTRIES_KEY, ACTIVE_PROFILE_KEY]
  const previousValues = keys.map((key) => storage.getItem(key))
  try {
    const serializedProfiles = JSON.stringify(data.profiles)
    const serializedEntries = JSON.stringify(data.entries)
    storage.setItem(PROFILES_KEY, serializedProfiles)
    storage.setItem(ENTRIES_KEY, serializedEntries)
    storage.setItem(ACTIVE_PROFILE_KEY, data.activeProfileId)

    const savedProfiles = parseArray(storage.getItem(PROFILES_KEY), normalizeProfile)
    const savedEntries = parseArray(storage.getItem(ENTRIES_KEY), normalizeEntry)
    if (storage.getItem(PROFILES_KEY) !== serializedProfiles || storage.getItem(ENTRIES_KEY) !== serializedEntries || storage.getItem(ACTIVE_PROFILE_KEY) !== data.activeProfileId || savedProfiles?.length !== data.profiles.length || savedEntries?.length !== data.entries.length) {
      throw new Error('No se pudo verificar el guardado local. Se conservaron los datos anteriores para reintentar.')
    }
    const savedProfileIds = new Set(data.profiles.map((profile) => profile.id))
    if (data.entries.some((entry) => !savedProfileIds.has(entry.profileId))) {
      throw new Error('La verificación detectó pesadas sin perfil asociado. Los datos originales siguen intactos.')
    }
  } catch (error) {
    keys.forEach((key, index) => {
      try {
        if (previousValues[index] === null) storage.removeItem(key)
        else storage.setItem(key, previousValues[index]!)
      } catch {
        // Keep the original exception; the legacy source keys are never removed.
      }
    })
    throw error
  }
}

export function loadAppData(storage: Storage = window.localStorage): AppData {
  if (storage.getItem(MIGRATION_KEY) === 'true') {
    const current = readCurrentData(storage)
    if (!current) throw new Error('No se encontraron los datos v2 aunque la migración figura como completa.')
    return current
  }

  const existingProfiles = parseArray(storage.getItem(PROFILES_KEY), normalizeProfile) ?? []
  const profiles = existingProfiles.length ? existingProfiles : [createLegacyProfile(storage)]
  const defaultProfileId = profiles[0].id
  const currentEntries = parseArray(storage.getItem(ENTRIES_KEY), normalizeEntry) ?? []
  const legacyEntries = parseArray(storage.getItem(LEGACY_ENTRIES_KEY), normalizeEntry) ?? []
  const profileIds = new Set(profiles.map((profile) => profile.id))
  const entriesById = new Map<string, Entry>()

  for (const entry of [...legacyEntries, ...currentEntries]) {
    const profileId = entry.profileId && profileIds.has(entry.profileId) ? entry.profileId : defaultProfileId
    entriesById.set(entry.id, { ...entry, profileId })
  }

  const entries = [...entriesById.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const savedActive = storage.getItem(ACTIVE_PROFILE_KEY)
  const data = { profiles, entries, activeProfileId: savedActive && profileIds.has(savedActive) ? savedActive : defaultProfileId }
  persistAndVerify(storage, data)
  storage.setItem(MIGRATION_KEY, 'true')
  if (storage.getItem(MIGRATION_KEY) !== 'true') throw new Error('No se pudo registrar el fin de la migración. Puedes volver a intentarlo.')
  return data
}

export function saveAppData(data: AppData, storage: Storage = window.localStorage) {
  if (!data.profiles.some((profile) => profile.id === data.activeProfileId)) throw new Error('El perfil activo no existe.')
  if (data.entries.some((entry) => !data.profiles.some((profile) => profile.id === entry.profileId))) throw new Error('Hay pesadas sin un perfil válido asociado.')
  persistAndVerify(storage, data)
}
