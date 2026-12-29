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
}

export const projectStreamGrayscale = (
  participants: readonly GrayscaleSourceParticipant[],
  deadIds: ReadonlySet<string>,
  enabled: boolean,
): StreamGrayscaleParticipant[] | undefined =>
  enabled
    ? participants
        .filter(({ id, isSelf, isConfirmedRole }) => !deadIds.has(id) && !isSelf && !isConfirmedRole)
        .map(({ id, name, score }) => ({ id, name, score }))
    : undefined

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
