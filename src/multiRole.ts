export type RoleKind = 'seer' | 'medium' | 'guard' | 'partner' | 'claim'
export const roleTemplates: Record<RoleKind, string> = {
  seer: '占い師', medium: '霊媒師', guard: '騎士', partner: '共有者', claim: 'パン屋',
}
export type Candidate = { id: string; label: string }
export type JudgmentRules = { mode: 'default' | 'extended' | 'free'; candidates: Candidate[] }
export type RoleDefinition = { id: string; name: string } & (
  { kind: 'seer' | 'medium'; judgment: JudgmentRules } |
  { kind: 'guard' | 'partner' | 'claim'; judgment?: never }
)
export type Judgment = { kind: 'black' | 'white' } | { kind: 'candidate'; id: string } | { kind: 'text'; value: string }
export type Finding = { targetId: string; judgment: Judgment | null }
// A previous v3 save has one object per day; new edits use an ordered array.
export type DayFindings = Finding | Finding[]
export type JudgmentClaim = { kind: 'seer' | 'medium'; findings: Record<number, DayFindings> }

export const findingArray = (value: DayFindings | undefined): Finding[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]
export const hasFinding = (finding: Finding): boolean => !!(finding.targetId || finding.judgment)
export const emptyFinding = (): Finding => ({ targetId: '', judgment: null })

/** Unedited medium rows follow the previous day's valid executions.
 * Once the user edits a day, preserve that day's explicitly recorded targets and marks.
 */
export function findingsForDay(claim: JudgmentClaim, day: number, events: readonly LifeEvent[]): Finding[] {
  const value = claim.findings[day]
  const stored = findingArray(value)
  if (Array.isArray(value) || stored.some(hasFinding) || claim.kind !== 'medium') {
    return stored.length ? stored : [emptyFinding()]
  }
  const invalid = lifeAt(events, abilityTime(day - 1)).invalid
  const targets = [...new Set(events.filter(event => event.day === day - 1 &&
    event.kind === 'execution' && !invalid.has(event.id)).map(event => event.playerId))]
  return targets.length ? targets.map(targetId => ({ targetId, judgment: null })) : [emptyFinding()]
}
export type Claim = { id: string; roleId: string; playerId: string; withdrawn: boolean } & (
  JudgmentClaim |
  { kind: 'guard'; targets: Record<number, string[]> } |
  { kind: 'partner'; partners: string[] } |
  { kind: 'claim' }
)
export const timings = ['beforeVote', 'afterVote', 'beforeAbility', 'afterAbility'] as const
export type Timing = typeof timings[number]
export type LifeKind = 'execution' | 'dayDeath' | 'death' | 'revival'
export const lifeLabels: Record<LifeKind, string> = { execution: '処刑', dayDeath: '昼の死亡', death: '死亡', revival: '蘇生' }
export const timingLabels: Record<Timing, string> = {
  beforeVote: '昼・投票前', afterVote: '昼・投票後', beforeAbility: '夜・能力記録前', afterAbility: '夜・能力記録後',
}
export const lifeTimings: Record<LifeKind, readonly Timing[]> = {
  execution: ['afterVote'], dayDeath: ['beforeVote', 'afterVote'], death: ['afterAbility'], revival: timings,
}
export type LifeEvent = { id: string; day: number; timing: Timing; kind: LifeKind; playerId: string }
export type Votes = Record<string, string>
export type RunoffRound = { candidateIds: string[]; votes: Votes }
export type MultiRoleBoard = {
  selfRole: string
  roleDefinitions: RoleDefinition[]
  dayCount: number
  events: LifeEvent[]
  noEvents: Partial<Record<number, ('execution' | 'death')[]>>
  claims: Claim[]
  grayscaleExcludedIds: string[]
  votesByDay: Votes[]
  runoffByDay: Record<string, RunoffRound>[]
  activeVoteDayIndex: number
}
export type PresetRole = { name: string; kind: RoleKind; judgment?: { mode: JudgmentRules['mode']; candidates: string[] } }
export type Preset = { name: string; roles: PresetRole[] }
export const PRESET_KEY = 'werewolf-board-role-presets-v1'

const basicSelfRoles = ['人狼', '狂人', '占い師', '霊媒師', '騎士', '村人'] as const

/** Keep the selection even if a role definition is renamed or removed. */
export function multiSelfRoleOptions(board: Pick<MultiRoleBoard, 'roleDefinitions' | 'selfRole'>): string[] {
  return [...new Set([...basicSelfRoles, ...board.roleDefinitions.map(role => role.name), board.selfRole])]
    .filter(name => name.trim())
}

export function safeSelfRoleFileName(label: string): string {
  const forbidden = new Set(['<', '>', ':', '"', '/', String.fromCharCode(92), '|', '?', '*'])
  const safe = Array.from(label, char => char.charCodeAt(0) < 32 || forbidden.has(char) ? '＿' : char).join('').trim()
  return Array.from(safe || '村人').slice(0, 80).join('')
}
export function createDefinition(kind: RoleKind, name = roleTemplates[kind]): RoleDefinition {
  const base = { id: crypto.randomUUID(), name }
  if (kind === 'seer' || kind === 'medium') return { ...base, kind, judgment: { mode: 'default', candidates: [] } }
  return { ...base, kind }
}

export function addJudgmentCandidate(role: RoleDefinition, rawLabel: string): RoleDefinition | null {
  const label = rawLabel.trim()
  const rules = role.judgment
  if (!rules || rules.mode !== 'extended' || !label ||
      ['黒', '白', '未入力'].includes(label) || rules.candidates.some(item => item.label === label)) return null
  return { ...role, judgment: { ...rules, candidates: [...rules.candidates, { id: crypto.randomUUID(), label }] } }
}

export function createClaim(role: RoleDefinition, playerId: string): Claim {
  const base = { id: crypto.randomUUID(), roleId: role.id, playerId, withdrawn: false }
  switch (role.kind) {
    case 'seer':
    case 'medium': return { ...base, kind: role.kind, findings: {} }
    case 'guard': return { ...base, kind: role.kind, targets: {} }
    case 'partner': return { ...base, kind: role.kind, partners: [] }
    case 'claim': return { ...base, kind: role.kind }
  }
}

/** A CO row without actual results or targets can be deleted as an input correction. */
export function claimHasDetails(claim: Claim): boolean {
  if (claim.kind === 'seer' || claim.kind === 'medium') return Object.values(claim.findings).flatMap(findingArray).some(hasFinding)
  if (claim.kind === 'guard') return Object.values(claim.targets).some(ids => ids.length > 0)
  if (claim.kind === 'partner') return claim.partners.length > 0
  return false
}

/** Keep recorded COs as withdrawn; a newly entered, empty CO can be removed entirely. */
export function removeMultiClaim(board: MultiRoleBoard, claimId: string): MultiRoleBoard {
  const claim = board.claims.find(item => item.id === claimId)
  if (!claim || claim.withdrawn) return board
  return {
    ...board, claims: claimHasDetails(claim)
      ? board.claims.map(item => item.id === claimId ? { ...item, withdrawn: true } : item)
      : board.claims.filter(item => item.id !== claimId),
  }
}

/** Explicit cleanup for empty withdrawals from prior versions or a deliberate CO withdrawal. */
export function discardEmptyWithdrawnClaims(board: MultiRoleBoard, roleId: string): MultiRoleBoard {
  return {
    ...board, claims: board.claims.filter(claim =>
      claim.roleId !== roleId || !claim.withdrawn || claimHasDetails(claim)),
  }
}

export function removeRoleDefinition(board: MultiRoleBoard, roleId: string): MultiRoleBoard {
  if (board.claims.some(claim => claim.roleId === roleId)) return board
  return { ...board, roleDefinitions: board.roleDefinitions.filter(role => role.id !== roleId) }
}

export function runoffKey(round: number, candidates: readonly string[]): string {
  return JSON.stringify([round, [...candidates].sort()])
}

export function copyStandardBoard(
  days: readonly { executedId: string; bittenId: string; executedNone?: true; bittenNone?: true }[],
  tracks: Record<'seer' | 'medium' | 'guard', readonly {
    playerId: string; results: readonly { targetId: string; result: string }[]
  }[]>,
  votes: Votes[],
  runoff: ({ rounds: RunoffRound[] } | null)[],
  activeVoteDayIndex: number,
  selfRole = '村人',
): MultiRoleBoard {
  const roleDefinitions = (['seer', 'medium', 'guard'] as const).map(kind => createDefinition(kind))
  const claims: Claim[] = []
  for (const role of roleDefinitions) {
    if (role.kind !== 'seer' && role.kind !== 'medium' && role.kind !== 'guard') continue
    const seen = new Set<string>()
    for (const track of tracks[role.kind]) {
      if (!track.playerId) continue
      const claim = createClaim(role, track.playerId)
      claim.withdrawn = seen.has(track.playerId)
      seen.add(track.playerId)
      track.results.forEach((result, index) => {
        if (claim.kind === 'guard' && result.targetId) claim.targets[index + 1] = [result.targetId]
        if (claim.kind === 'seer' || claim.kind === 'medium') {
          const judgment: Judgment | null = result.result === '黒' ? { kind: 'black' } : result.result === '白' ? { kind: 'white' } : null
          if (result.targetId || judgment) claim.findings[index + 1] = { targetId: result.targetId, judgment }
        }
      })
      claims.push(claim)
    }
  }
  const events: LifeEvent[] = []
  const noEvents: MultiRoleBoard['noEvents'] = {}
  days.forEach((day, index) => {
    if (day.executedId) events.push({ id: crypto.randomUUID(), day: index + 1, kind: 'execution', timing: 'afterVote', playerId: day.executedId })
    if (day.bittenId) events.push({ id: crypto.randomUUID(), day: index + 1, kind: 'death', timing: 'afterAbility', playerId: day.bittenId })
    const none: ('execution' | 'death')[] = []
    if (!day.executedId && day.executedNone) none.push('execution')
    if (!day.bittenId && day.bittenNone) none.push('death')
    if (none.length) noEvents[index + 1] = none
  })
  const dayCount = Math.max(2, days.length)
  return normalizeMultiRoleDays({
    selfRole: selfRole.trim() || '村人', roleDefinitions, claims, events, dayCount, noEvents, grayscaleExcludedIds: [],
    activeVoteDayIndex: Math.min(dayCount - 1, activeVoteDayIndex),
    votesByDay: Array.from({ length: dayCount }, (_, i) => ({ ...votes[i] })),
    runoffByDay: Array.from({ length: dayCount }, (_, i) => Object.fromEntries(
      (runoff[i]?.rounds ?? []).map((round, index) => [runoffKey(index, round.candidateIds), {
        candidateIds: [...round.candidateIds], votes: { ...round.votes },
      }]),
    )),
  })
}

/** Keep one extra day after the most recent entered life event or explicit absence. */
export function normalizeMultiRoleDays(board: MultiRoleBoard): MultiRoleBoard {
  let count = Math.max(2, board.dayCount)
  for (const event of board.events) count = Math.max(count, event.day + 1)
  for (const [day, none] of Object.entries(board.noEvents)) {
    if (none?.length) count = Math.max(count, Number(day) + 1)
  }
  if (count === board.dayCount) return board
  return {
    ...board,
    dayCount: count,
    votesByDay: [...board.votesByDay, ...Array.from({ length: count - board.votesByDay.length }, () => ({}))],
    runoffByDay: [...board.runoffByDay, ...Array.from({ length: count - board.runoffByDay.length }, () => ({}))],
  }
}
export const eventOrder = (event: Pick<LifeEvent, 'day' | 'timing'>): number =>
  (event.day - 1) * timings.length + timings.indexOf(event.timing)

export function lifeAt(events: readonly LifeEvent[], through = Infinity) {
  const dead = new Set<string>()
  const invalid = new Set<string>()
  const ordered = [...events].sort((left, right) => eventOrder(left) - eventOrder(right))
  for (const event of ordered) {
    if (eventOrder(event) > through) break
    const revival = event.kind === 'revival'
    if (dead.has(event.playerId) !== revival) {
      invalid.add(event.id)
    } else if (revival) {
      dead.delete(event.playerId)
    } else {
      dead.add(event.playerId)
    }
  }
  return { dead, invalid }
}

export const voteTime = (day: number) => eventOrder({ day, timing: 'beforeVote' })
export const abilityTime = (day: number) => eventOrder({ day, timing: 'beforeAbility' })

export function addLifeEvent(board: MultiRoleBoard, event: LifeEvent): MultiRoleBoard | null {
  const events = [...board.events, event]
  if (lifeAt(events).invalid.has(event.id)) return null
  const noEvents = { ...board.noEvents, [event.day]: board.noEvents[event.day]?.filter(kind => kind !== event.kind) ?? [] }
  return { ...board, events, noEvents }
}

/** Quick entry changes a single execution/death and leaves other events and their order intact. */
export function setQuickLifeEvent(
  board: MultiRoleBoard, day: number, kind: 'execution' | 'death',
  id: string | null, playerId: string, markNone = false,
): MultiRoleBoard | null {
  if (!Number.isInteger(day) || day < 1 || day > board.dayCount) return null
  const existing = id === null ? undefined : board.events.find(event => event.id === id)
  if (id !== null && (!existing || existing.day !== day || existing.kind !== kind)) return null
  if (playerId && !existing) {
    return addLifeEvent(board, { id: crypto.randomUUID(), day, kind, timing: lifeTimings[kind][0], playerId })
  }
  const events = existing
    ? playerId ? board.events.map(event => event.id === existing.id ? { ...event, playerId } : event)
      : board.events.filter(event => event.id !== existing.id)
    : board.events
  if (playerId && existing && lifeAt(events).invalid.has(existing.id)) return null
  const other = board.noEvents[day]?.filter(value => value !== kind) ?? []
  const anyRemaining = events.some(event => event.day === day && event.kind === kind)
  return { ...board, events, noEvents: { ...board.noEvents, [day]: !anyRemaining && markNone ? [...other, kind] : other } }
}

/** Edit the selected event without moving it relative to other same-time events. */
export function replaceLifeEvent(board: MultiRoleBoard, event: LifeEvent): MultiRoleBoard | null {
  const existing = board.events.find(item => item.id === event.id)
  if (!existing || existing.day !== event.day || existing.kind !== event.kind ||
      !event.playerId || !lifeTimings[event.kind].includes(event.timing)) return null
  const events = board.events.map(item => item.id === event.id ? event : item)
  if (lifeAt(events).invalid.has(event.id)) return null
  return { ...board, events }
}

export function moveLifeEvent(board: MultiRoleBoard, id: string, delta: number): MultiRoleBoard {
  const index = board.events.findIndex(event => event.id === id)
  if (index < 0) return board
  const moment = eventOrder(board.events[index])
  const peers = board.events.flatMap((event, i) => eventOrder(event) === moment ? [i] : [])
  const other = peers[peers.indexOf(index) + delta]
  if (other === undefined) return board
  const events = [...board.events]
  events[index] = board.events[other]
  events[other] = board.events[index]
  return { ...board, events }
}

export function judgmentText(judgment: Judgment | null, role: RoleDefinition): string {
  if (!judgment) return ''
  switch (judgment.kind) {
    case 'black': return '●'
    case 'white': return '○'
    case 'text': return judgment.value
    case 'candidate': return role.judgment?.candidates.find(candidate => candidate.id === judgment.id)?.label ?? ''
  }
}

export function presetRoles(roles: readonly RoleDefinition[]): PresetRole[] {
  return roles.map(role => ({
    name: role.name, kind: role.kind,
    ...(role.judgment && { judgment: { mode: role.judgment.mode, candidates: role.judgment.candidates.map(item => item.label) } }),
  }))
}

export function instantiatePreset(preset: Preset): RoleDefinition[] {
  return preset.roles.map(item => {
    const role = createDefinition(item.kind, item.name)
    if (!role.judgment || !item.judgment) return role
    return { ...role, judgment: {
      mode: item.judgment.mode,
      candidates: item.judgment.candidates.map(label => ({ id: crypto.randomUUID(), label })),
    } }
  })
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error('invalid-multi-role-data')
}
function object(value: unknown): Record<string, unknown> {
  valid(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}
function array(value: unknown): unknown[] {
  valid(Array.isArray(value))
  return value
}
function string(value: unknown): string {
  valid(typeof value === 'string' && value.trim())
  return value
}
function uniqueStrings(value: unknown): string[] {
  const values = array(value).map(string)
  valid(new Set(values).size === values.length)
  return values
}
function integer(value: unknown, min: number, max: number): number {
  valid(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max)
  return value
}
function roleKind(value: unknown): RoleKind {
  valid(typeof value === 'string' && Object.hasOwn(roleTemplates, value))
  return value as RoleKind
}
function judgmentMode(value: unknown): JudgmentRules['mode'] {
  valid(value === 'default' || value === 'extended' || value === 'free')
  return value
}

export function readPresets(raw: string | null): Preset[] {
  if (raw === null) return []
  const root = object(JSON.parse(raw))
  valid(root.version === 1)
  return array(root.presets).map(value => {
    const preset = object(value)
    return { name: string(preset.name), roles: array(preset.roles).map(value => {
      const role = object(value)
      const kind = roleKind(role.kind)
      const name = string(role.name)
      if (kind !== 'seer' && kind !== 'medium') return { name, kind }
      const judgment = object(role.judgment)
      return { name, kind, judgment: { mode: judgmentMode(judgment.mode), candidates: uniqueStrings(judgment.candidates) } }
    }) }
  })
}

export function validateMultiRoleBoard(raw: unknown, playerIds: ReadonlySet<string>, fallbackSelfRole = '村人'): MultiRoleBoard {
  const board = object(raw)
  const selfRole = board.selfRole === undefined ? fallbackSelfRole : string(board.selfRole)
  valid(selfRole.trim())
  const dayCount = integer(board.dayCount, 2, Number.MAX_SAFE_INTEGER)
  const dayKey = (key: string) => valid(String(integer(Number(key), 1, dayCount)) === key)
  const player = (value: unknown) => valid(playerIds.has(string(value)))
  const players = (value: unknown) => uniqueStrings(value).forEach(player)
  const roles = new Map<string, { kind: RoleKind; mode?: JudgmentRules['mode']; candidates: Set<string> }>()
  for (const value of array(board.roleDefinitions)) {
    const role = object(value)
    const id = string(role.id)
    const kind = roleKind(role.kind)
    string(role.name)
    valid(!roles.has(id))
    const candidates = new Set<string>()
    let mode: JudgmentRules['mode'] | undefined
    if (kind === 'seer' || kind === 'medium') {
      const rules = object(role.judgment)
      mode = judgmentMode(rules.mode)
      const labels = new Set<string>()
      for (const value of array(rules.candidates)) {
        const candidate = object(value)
        const id = string(candidate.id)
        const label = string(candidate.label)
        valid(!candidates.has(id) && !labels.has(label))
        candidates.add(id)
        labels.add(label)
      }
    } else {
      valid(role.judgment === undefined)
    }
    roles.set(id, { kind, mode, candidates })
  }
  const eventIds = new Set<string>()
  for (const value of array(board.events)) {
    const event = object(value)
    const id = string(event.id)
    valid(!eventIds.has(id))
    eventIds.add(id)
    integer(event.day, 1, dayCount)
    player(event.playerId)
    const kind = string(event.kind) as LifeKind
    valid(Object.hasOwn(lifeTimings, kind) && lifeTimings[kind].includes(event.timing as Timing))
  }
  for (const [day, value] of Object.entries(object(board.noEvents))) {
    dayKey(day)
    valid(uniqueStrings(value).every(kind => kind === 'execution' || kind === 'death'))
  }
  const claimIds = new Set<string>()
  const active = new Set<string>()
  for (const value of array(board.claims)) {
    const claim = object(value)
    const id = string(claim.id)
    const role = roles.get(string(claim.roleId))
    valid(role && role.kind === claim.kind && !claimIds.has(id) && typeof claim.withdrawn === 'boolean')
    claimIds.add(id)
    player(claim.playerId)
    const key = JSON.stringify([claim.roleId, claim.playerId])
    if (!claim.withdrawn) {
      valid(!active.has(key))
      active.add(key)
    }
    if (role.kind === 'seer' || role.kind === 'medium') {
      for (const [day, value] of Object.entries(object(claim.findings))) {
        dayKey(day)
        for (const item of Array.isArray(value) ? value : [value]) {
          const finding = object(item)
          if (finding.targetId !== '') player(finding.targetId)
          if (finding.judgment === null) continue
          const judgment = object(finding.judgment)
          if (judgment.kind === 'candidate') valid(role.mode === 'extended' && role.candidates.has(string(judgment.id)))
          else if (judgment.kind === 'text') valid(role.mode === 'free' && string(judgment.value))
          else valid(role.mode !== 'free' && (judgment.kind === 'black' || judgment.kind === 'white'))
        }
      }
    }
    if (role.kind === 'guard') {
      for (const [day, value] of Object.entries(object(claim.targets))) {
        dayKey(day)
        players(value)
      }
    }
    if (role.kind === 'partner') players(claim.partners)
  }
  players(board.grayscaleExcludedIds)
  integer(board.activeVoteDayIndex, 0, dayCount - 1)
  const checkVotes = (value: unknown, targets?: Set<string>) => {
    for (const [from, to] of Object.entries(object(value))) {
      player(from)
      player(to)
      if (targets) valid(targets.has(to as string))
    }
  }
  const votesByDay = array(board.votesByDay)
  const runoffByDay = array(board.runoffByDay)
  valid(votesByDay.length === dayCount && runoffByDay.length === dayCount)
  votesByDay.forEach(value => checkVotes(value))
  for (const rounds of runoffByDay) {
    for (const [key, value] of Object.entries(object(rounds))) {
      const round = object(value)
      const ids = uniqueStrings(round.candidateIds)
      valid(ids.length >= 2 && (key === runoffKey(0, ids) || key === runoffKey(1, ids)))
      ids.forEach(player)
      checkVotes(round.votes, new Set(ids))
    }
  }
  return { ...raw as MultiRoleBoard, selfRole }
}

export function referencesPlayer(board: MultiRoleBoard, id: string): boolean {
  const inVotes = (votes: Votes) => Object.hasOwn(votes, id) || Object.values(votes).includes(id)
  return board.events.some(event => event.playerId === id) ||
    board.claims.some(claim => claim.playerId === id ||
      ((claim.kind === 'seer' || claim.kind === 'medium') && Object.values(claim.findings).flatMap(findingArray).some(finding => finding.targetId === id)) ||
      (claim.kind === 'guard' && Object.values(claim.targets).some(targets => targets.includes(id))) ||
      (claim.kind === 'partner' && claim.partners.includes(id))) ||
    board.votesByDay.some(inVotes) || board.runoffByDay.some(rounds => Object.values(rounds)
      .some(round => round.candidateIds.includes(id) || inVotes(round.votes)))
}
