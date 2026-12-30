export type DayRecord = {
  executedId: string
  bittenId: string
  executedNone?: true
  bittenNone?: true
}

export type DayEntryKey = 'executedId' | 'bittenId'

const noneKey = (key: DayEntryKey): 'executedNone' | 'bittenNone' =>
  key === 'executedId' ? 'executedNone' : 'bittenNone'

export const createDayRecord = (): DayRecord => ({ executedId: '', bittenId: '' })

export const hasLifeEntry = (day: DayRecord): boolean =>
  Boolean(day.executedId || day.bittenId || day.executedNone || day.bittenNone)

/** Extend to the day after the last life record. Never delete existing day columns or their data. */
export function normalizeVisibleDays(source: DayRecord[]): DayRecord[] {
  let count = Math.max(2, source.length)
  source.forEach((day, index) => {
    if (hasLifeEntry(day)) count = Math.max(count, index + 2)
  })
  if (count === source.length) return source
  return [...source, ...Array.from({ length: count - source.length }, createDayRecord)]
}

export function daySelectValue(day: DayRecord, key: DayEntryKey): string {
  return day[key] ? 'player:' + day[key] : day[noneKey(key)] ? 'none' : ''
}

export function setDayEntry(day: DayRecord, key: DayEntryKey, selection: string): DayRecord {
  const next = { ...day, [key]: selection.startsWith('player:') ? selection.slice(7) : '' }
  delete next[noneKey(key)]
  if (selection === 'none') next[noneKey(key)] = true
  return next
}

/** Legacy blank IDs were ambiguous. Only an explicit true flag means "none". */
export function normalizeImportedDays(source: unknown): DayRecord[] {
  if (!Array.isArray(source)) return normalizeVisibleDays([])
  const mapped = source.map((item): DayRecord => {
    const obj = item && typeof item === 'object' && !Array.isArray(item) ? item as Record<string, unknown> : {}
    const day: DayRecord = {
      executedId: typeof obj.executedId === 'string' ? obj.executedId : '',
      bittenId: typeof obj.bittenId === 'string' ? obj.bittenId : '',
    }
    if (!day.executedId && obj.executedNone === true) day.executedNone = true
    if (!day.bittenId && obj.bittenNone === true) day.bittenNone = true
    return day
  })
  return normalizeVisibleDays(mapped)
}

export function pruneDaysByValidIds(source: DayRecord[], validIds: Set<string>): DayRecord[] {
  return source.map(day => ({
    ...day,
    executedId: validIds.has(day.executedId) ? day.executedId : '',
    bittenId: validIds.has(day.bittenId) ? day.bittenId : '',
  }))
}