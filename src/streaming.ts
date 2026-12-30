import type { StreamGrayscaleParticipant } from './grayscale'
import type { MultiStreamData } from './multiStreamProjection'

export const STREAM_WINDOW_QUERY_KEY = 'view'
export const STREAM_WINDOW_QUERY_VALUE = 'stream'
export const STREAM_OVERLAY_STORAGE_KEY = 'werewolf-board-stream-overlay'

export type StreamRoleResultItem = {
  id: string
  roleLabel: string
  actorName: string
  // Optional for compatibility with older overlay payloads.
  actorId?: string
  targetName: string
  resultMark: string
  resultText: string
}

export type StreamDaySummary = {
  dayNumber: number
  executedName: string
  bittenName: string
  executedNone?: boolean
  bittenNone?: boolean
  roleResults: StreamRoleResultItem[]
}

export type StreamOverlayPayload = {
  multiRole?: MultiStreamData
  updatedAt: string
  activeDayNumber: number
  // Absent for legacy overlays, whose ambiguous blanks were displayed as none.
  lifeEntryExplicit?: boolean
  latestDayNumber: number
  daySummaries: StreamDaySummary[]
  roleActorsByLabel: Partial<Record<'占い師' | '霊媒師' | '騎士', string[]>>
  comment: string
  // Absent for old overlay payloads or when grayscale is disabled.
  grayscale?: StreamGrayscaleParticipant[]
  roleGrayscaleByLabel?: Partial<Record<'占い師' | '霊媒師' | '騎士', StreamGrayscaleParticipant[]>>
}

export const readStreamOverlayPayload = (): StreamOverlayPayload | null => {
  if (typeof window === 'undefined') {
    return null
  }

  const raw = window.localStorage.getItem(STREAM_OVERLAY_STORAGE_KEY)
  if (!raw) {
    return null
  }

  try {
    return JSON.parse(raw) as StreamOverlayPayload
  } catch {
    return null
  }
}

const hasAnyDayData = (summary: StreamDaySummary | undefined): boolean =>
  Boolean(summary && (summary.executedName || summary.bittenName || summary.executedNone ||
    summary.bittenNone || summary.roleResults.length > 0))

export function buildOrderedDaySummaries(payload: StreamOverlayPayload | null): (StreamDaySummary | undefined)[] {
  if (!payload) return []
  const summaryMap = new Map(payload.daySummaries.map(summary => [summary.dayNumber, summary]))
  return Array.from({ length: payload.latestDayNumber }, (_, index) => summaryMap.get(index + 1))
}

export function buildStandardLifeHistory(
  orderedSummaries: (StreamDaySummary | undefined)[], kind: 'execution' | 'death', explicit = false,
): string {
  const values: string[] = []
  orderedSummaries.forEach((summary, index) => {
    const name = kind === 'execution' ? summary?.executedName : summary?.bittenName
    const none = kind === 'execution' ? summary?.executedNone : summary?.bittenNone
    if (name) {
      values.push(name)
      return
    }
    if (none) {
      values.push('なし')
      return
    }
    const progressed = (kind === 'execution' && Boolean(summary?.bittenName || summary?.bittenNone)) ||
      orderedSummaries.slice(index + 1).some(next => hasAnyDayData(next))
    if (progressed) values.push(explicit ? '未入力' : 'なし')
  })
  return values.join(' > ')
}