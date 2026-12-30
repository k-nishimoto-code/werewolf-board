import {
  findingArray, hasFinding, judgmentText, lifeAt, timingLabels, type LifeKind, type MultiRoleBoard,
} from './multiRole.ts'
import type { StreamGrayscaleParticipant } from './grayscale'

export const MULTI_STREAM_STATUS_KEY = 'werewolf-board-multi-stream-status'
export type MultiStreamStatus = { revision: string; omitted: number }
type HistoryDay = {
  day: number
  execution: string[] | null
  death: string[] | null
  daytime: string[]
  revival: string[]
}
type Detail = { day: number; text: string }
export type MultiStreamActor = { id: string; name: string; details: Detail[] }
export type MultiStreamData = {
  revision: string
  latestDay: number
  days: HistoryDay[]
  roles: { id: string; name: string; actors: MultiStreamActor[] }[]
  comment: string
  grayscale?: StreamGrayscaleParticipant[]
}
type Player = StreamGrayscaleParticipant & { manualScore?: number }

export function projectMultiStream(board: MultiRoleBoard, players: readonly Player[], comment: string, showGrayscale: boolean): MultiStreamData {
  const { dead, invalid } = lifeAt(board.events)
  const excluded = new Set(board.grayscaleExcludedIds)
  const names = new Map(players.map(player => [player.id, player.name]))
  const rosterOrder = new Map(players.map((player, index) => [player.id, index]))
  const name = (id: string) => names.get(id) ?? ''
  const validEvents = board.events.filter(event => !invalid.has(event.id))
  const latestDay = Math.max(
    1, board.activeVoteDayIndex + 1,
    ...board.events.map(event => event.day),
    ...Object.entries(board.noEvents).filter(([, items]) => items?.length).map(([day]) => Number(day)),
    ...board.claims.filter(claim => !claim.withdrawn).flatMap(claim => {
      if (claim.kind === 'seer' || claim.kind === 'medium') {
        return Object.entries(claim.findings).filter(([, value]) => findingArray(value).some(hasFinding)).map(([day]) => Number(day))
      }
      if (claim.kind === 'guard') return Object.entries(claim.targets).filter(([, ids]) => ids.length).map(([day]) => Number(day))
      return []
    }),
  )
  const days = Array.from({ length: latestDay }, (_, index): HistoryDay => {
    const day = index + 1
    const events = validEvents.filter(event => event.day === day)
    const namesFor = (kind: LifeKind) => events.filter(event => event.kind === kind).map(event => {
      const multiple = events.filter(other => other.playerId === event.playerId).length > 1
      return name(event.playerId) + (multiple ? '（' + timingLabels[event.timing] + '）' : '')
    })
    const getHistory = (kind: 'execution' | 'death') => {
      const values = namesFor(kind)
      return values.length || board.noEvents[day]?.includes(kind) ? values : null
    }
    return { day, execution: getHistory('execution'), death: getHistory('death'), daytime: namesFor('dayDeath'), revival: namesFor('revival') }
  })
  const roles = board.roleDefinitions.flatMap(role => {
    const groups = new Set<string>()
    const actors = board.claims.filter(claim => claim.roleId === role.id && !claim.withdrawn && names.has(claim.playerId)).flatMap(claim => {
      let details: Detail[] = []
      if (claim.kind === 'seer' || claim.kind === 'medium') {
        details = Object.entries(claim.findings).flatMap(([day, value]) => {
          const texts = findingArray(value).filter(hasFinding).map(item => name(item.targetId) + judgmentText(item.judgment, role)).filter(Boolean)
          return texts.length ? [{ day: Number(day), text: texts.join('、') }] : []
        }).sort((a, b) => a.day - b.day)
      } else if (claim.kind === 'guard') {
        details = Object.entries(claim.targets).filter(([, ids]) => ids.length).map(([day, ids]) => ({
          day: Number(day), text: day + '日夜 ' + ids.map(name).join('、'),
        }))
      } else if (claim.kind === 'partner' && claim.partners.length) {
        const members = [...new Set([claim.playerId, ...claim.partners])].filter(id => names.has(id))
          .sort((a, b) => (rosterOrder.get(a) ?? Infinity) - (rosterOrder.get(b) ?? Infinity))
        const key = JSON.stringify(members)
        // Combine only identical claimed groups, never infer a larger group from conflicting claims.
        if (groups.has(key)) return []
        groups.add(key)
        details = [{ day: 0, text: members.map(name).join('・') }]
      }
      return [{ id: claim.id, name: name(claim.playerId), details }]
    })
    return actors.length ? [{ id: role.id, name: role.name, actors }] : []
  })
  return {
    revision: crypto.randomUUID(), latestDay, days, roles, comment,
    grayscale: showGrayscale ? players.filter(player => !dead.has(player.id) && !excluded.has(player.id))
      .map(({ id, name, score, manualScore }) => ({ id, name, score: manualScore ?? score })) : undefined,
  }
}

export function streamHistory(days: HistoryDay[], key: 'execution' | 'death'): string {
  const latest = days.at(-1)
  const visible = latest && latest[key] === null && !(key === 'execution' && latest.death !== null)
    ? days.slice(0, -1) : days
  return visible.map(day => {
    const entries = day[key]
    return entries === null ? '未入力' : entries.join('、') || 'なし'
  }).join(' → ')
}

export function limitMultiStream(data: MultiStreamData, level: number) {
  if (!level) return { data, omitted: 0 }
  let omitted = 0
  const trim = (value: string, length: number) => {
    const chars = Array.from(value)
    if (chars.length <= length) return value
    omitted += 1
    return chars.slice(0, length - 1).join('') + '…'
  }
  const keepDays = level === 1 ? 4 : level === 2 ? 2 : 1
  const firstDay = Math.max(1, data.latestDay - keepDays + 1)
  const limit = level >= 4 ? 18 : level >= 3 ? 42 : Infinity
  const actorLimit = level >= 6 ? 1 : level >= 5 ? 2 : Infinity
  const roleLimit = level >= 8 ? 0 : level >= 7 ? 3 : Infinity
  const days = data.days.filter(day => day.day >= firstDay)
  for (const day of data.days) {
    if (day.day < firstDay) {
      omitted += (day.execution?.length || Number(day.execution !== null)) +
        (day.death?.length || Number(day.death !== null)) + day.daytime.length + day.revival.length
    }
  }
  const trimNames = (names: string[]) => {
    const maximum = level >= 7 ? 2 : level >= 6 ? 4 : Infinity
    omitted += Math.max(0, names.length - maximum)
    return names.slice(0, maximum).map(name => trim(name, limit))
  }
  const roles = data.roles.slice(0, roleLimit).map(role => {
    omitted += Math.max(0, role.actors.length - actorLimit)
    return { ...role, name: trim(role.name, limit), actors: role.actors.slice(0, actorLimit).map(actor => {
      const details = actor.details.filter(detail => !detail.day || detail.day >= firstDay)
      omitted += actor.details.length - details.length
      return { ...actor, name: trim(actor.name, limit), details: details.map(detail => ({ ...detail, text: trim(detail.text, limit) })) }
    }) }
  })
  omitted += data.roles.slice(roleLimit).reduce((count, role) => count + role.actors.length, 0)
  let grayscale = data.grayscale
  if (grayscale && level >= 8) {
    omitted += grayscale.length
    grayscale = undefined
  } else if (grayscale && level >= 4) {
    const maximum = level >= 7 ? 6 : level >= 6 ? 9 : Infinity
    omitted += Math.max(0, grayscale.length - maximum)
    grayscale = grayscale.slice(0, maximum).map(player => ({ ...player, name: trim(player.name, limit) }))
  }
  const comment = level >= 8 ? '' : trim(data.comment, level >= 5 ? 36 : level >= 3 ? 120 : Infinity)
  if (level >= 8 && data.comment) omitted += 1
  if (level >= 9) {
    omitted += days.reduce((count, day) => count + (day.execution?.length ?? 0) + (day.death?.length ?? 0) + day.daytime.length + day.revival.length, 0)
    return { data: { ...data, days: [], roles, grayscale, comment }, omitted: Math.max(1, omitted) }
  }
  return {
    data: { ...data, roles, grayscale, comment, days: days.map(day => ({
      ...day, execution: day.execution && trimNames(day.execution), death: day.death && trimNames(day.death),
      daytime: trimNames(day.daytime), revival: trimNames(day.revival),
    })) },
    omitted,
  }
}
