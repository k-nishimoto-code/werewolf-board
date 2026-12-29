// Grayscale is a projection of the existing 0–10 participant score.
// Only the data required for the public overlay is copied.
export type StreamGrayscaleParticipant = {
  id: string
  name: string
  score: number
}

export type GrayscaleGroup = {
  score: number
  participants: StreamGrayscaleParticipant[]
}

function getParticipantNumber(name: string): number | null {
  const match = name.normalize('NFKC').match(/^\s*(\d+)\./)
  if (!match) return null
  const value = Number(match[1])
  return Number.isSafeInteger(value) ? value : null
}

type GrayscaleSourceParticipant = StreamGrayscaleParticipant & {
  isSelf?: boolean
  isConfirmedRole?: boolean
  // Saved only while an automatic rule overrides the manual score.
  manualScore?: number
}

type GrayscaleRoleTrack = {
  playerId: string
  results: readonly { targetId: string; result: string }[]
}

type GrayscaleRoleTracks = Record<'seer' | 'medium' | 'guard', readonly GrayscaleRoleTrack[]>

export const getRoleGrayscaleExclusions = (
  participants: readonly GrayscaleSourceParticipant[],
  roleTracks: GrayscaleRoleTracks,
): ReadonlySet<string> => {
  const players = new Map(participants.map(player => [player.id, player]))
  const excluded = new Set<string>()
  for (const tracks of Object.values(roleTracks)) {
    for (const track of tracks) {
      if (players.has(track.playerId)) excluded.add(track.playerId)
    }
  }
  for (const track of roleTracks.seer) {
    const seer = players.get(track.playerId)
    if (!seer || (!seer.isSelf && !seer.isConfirmedRole)) continue
    for (const result of track.results) {
      if ((result.result === '白' || result.result === '黒') && players.has(result.targetId)) excluded.add(result.targetId)
    }
  }
  return excluded
}

// Compute scores from the current self-view facts, irrespective of the stream toggle.
export const getAutomaticGrayscaleScores = (
  participants: readonly GrayscaleSourceParticipant[],
  roleTracks: GrayscaleRoleTracks,
): ReadonlyMap<string, number> => {
  const selfIds = new Set(participants.filter(player => player.isSelf).map(player => player.id))
  const playerIds = new Set(participants.map(player => player.id))
  const scores = new Map<string, number>()

  for (const tracks of Object.values(roleTracks)) {
    if (!tracks.some(track => selfIds.has(track.playerId))) continue
    for (const { playerId } of tracks) {
      if (playerIds.has(playerId) && !selfIds.has(playerId)) scores.set(playerId, 0)
    }
  }
  for (const track of roleTracks.seer) {
    if (!playerIds.has(track.playerId) || selfIds.has(track.playerId)) continue
    if (track.results.some(result => result.result === '黒' && selfIds.has(result.targetId))) {
      scores.set(track.playerId, 0)
    }
  }
  // A black result from a self/confirmed seer determines the target's score.
  // White is not necessarily village-aligned, so it only affects strip visibility.
  const players = new Map(participants.map(player => [player.id, player]))
  for (const track of roleTracks.seer) {
    const seer = players.get(track.playerId)
    if (!seer || (!seer.isSelf && !seer.isConfirmedRole)) continue
    for (const result of track.results) {
      if (result.result === '黒' && playerIds.has(result.targetId)) scores.set(result.targetId, 0)
    }
  }
  // Explicit self/confirmed flags take precedence if contradictory data is entered.
  for (const player of participants) {
    if (player.isSelf || player.isConfirmedRole) scores.set(player.id, 10)
  }
  return scores
}

export const applyAutomaticGrayscaleScores = <T extends GrayscaleSourceParticipant>(
  participants: T[],
  roleTracks: GrayscaleRoleTracks,
): T[] => {
  const scores = getAutomaticGrayscaleScores(participants, roleTracks)
  let changed = false
  const result = participants.map(player => {
    const score = scores.get(player.id)
    if (score === undefined) {
      if (player.manualScore === undefined) return player
      changed = true
      return { ...player, score: player.manualScore, manualScore: undefined }
    }
    const manualScore = player.manualScore ?? player.score
    if (score === player.score && player.manualScore === manualScore) return player
    changed = true
    return { ...player, score, manualScore }
  })
  return changed ? result : participants
}

// Self is unique. Applying a new self selection clears the previous one.
export const assignSelfParticipant = <T extends GrayscaleSourceParticipant>(
  participants: T[],
  selfId: string,
): T[] => {
  if (!participants.some(player => player.id === selfId)) return participants
  return participants.map(player => {
    const isSelf = player.id === selfId
    return Boolean(player.isSelf) === isSelf ? player : { ...player, isSelf }
  })
}

export const projectRoleGrayscale = (
  participants: readonly GrayscaleSourceParticipant[],
  tracks: readonly GrayscaleRoleTrack[],
): StreamGrayscaleParticipant[] => {
  const players = new Map(participants.map(player => [player.id, player]))
  const result: StreamGrayscaleParticipant[] = []
  const seen = new Set<string>()
  for (const { playerId } of tracks) {
    const player = players.get(playerId)
    if (!player || seen.has(playerId)) continue
    seen.add(playerId)
    const { id, name, score } = player
    result.push({ id, name, score })
  }
  return result
}

export const projectStreamGrayscale = (
  participants: readonly GrayscaleSourceParticipant[],
  deadIds: ReadonlySet<string>,
  enabled: boolean,
  roleTracks?: GrayscaleRoleTracks,
): StreamGrayscaleParticipant[] | undefined => {
  if (!enabled) return undefined
  const roleExclusions = roleTracks ? getRoleGrayscaleExclusions(participants, roleTracks) : new Set<string>()
  return participants
    .filter(({ id, isSelf, isConfirmedRole }) => !deadIds.has(id) && !isSelf && !isConfirmedRole && !roleExclusions.has(id))
    .map(({ id, name, score }) => ({ id, name, score }))
}


export const groupStreamGrayscale = (
  participants: readonly StreamGrayscaleParticipant[],
): GrayscaleGroup[] => {
  const groups = new Map<number, StreamGrayscaleParticipant[]>()

  for (const participant of participants) {
    // Scores: 0 is black, 10 is white. Display black-to-white (ascending).
    // Score values from the editor and imported boards are already normalized.
    // Ignore invalid values if an older or malformed overlay sends one.
    if (!Number.isInteger(participant.score) || participant.score < 0 || participant.score > 10) continue
    const group = groups.get(participant.score) ?? []
    group.push(participant)
    groups.set(participant.score, group)
  }

  return [...groups]
    .sort(([left], [right]) => left - right)
    .map(([score, members]) => ({
      score,
      participants: members.sort((left, right) => {
        const leftNumber = getParticipantNumber(left.name)
        const rightNumber = getParticipantNumber(right.name)
        if (leftNumber === null) return rightNumber === null ? 0 : 1
        if (rightNumber === null) return -1
        return leftNumber - rightNumber
      }),
    }))
}

export const grayscaleColors = (score: number): { background: string; foreground: string } => {
  const channel = Math.round(16 + 22.8 * score)
  return {
    background: `rgb(${channel}, ${channel}, ${channel})`,
    // Choose black or white for sufficient contrast at each level.
    foreground: channel >= 118 ? '#111111' : '#ffffff',
  }
}
