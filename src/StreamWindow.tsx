import { useEffect, useMemo, useState } from 'react'
import './StreamWindow.css'
import StreamGrayscale from './StreamGrayscale'
import { grayscaleColors } from './grayscale'
import {
  readStreamOverlayPayload,
  STREAM_OVERLAY_STORAGE_KEY,
  type StreamDaySummary,
  type StreamOverlayPayload,
  type StreamRoleResultItem,
} from './streaming'

type StreamRoleSection = {
  title: '占い師' | '霊媒師' | '騎士'
  lines: StreamRoleLine[]
}

type StreamRoleLine = { key: string; text: string; score?: number }

function RoleLine({ line }: { line: StreamRoleLine }) {
  const score = line.score
  const validScore = typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 10
  return (
    <p>
      {validScore && <span className="stream-role-grayscale-swatch" style={{ background: grayscaleColors(score).background }} aria-label={`評価 ${score}`} title={`評価 ${score}`} data-score={score} />}
      {line.text}
    </p>
  )
}

const ROLE_SECTION_ORDER: StreamRoleSection['title'][] = ['占い師', '霊媒師', '騎士']

const formatRoleChunk = (item: StreamRoleResultItem): string => {
  const target = item.targetName || ''
  const mark = item.resultMark || ''
  return `${target}${mark}`
}

const hasAnyDayData = (summary: StreamDaySummary | undefined): boolean =>
  Boolean(summary && (summary.executedName || summary.bittenName || summary.roleResults.length > 0))

const buildOrderedDaySummaries = (payload: StreamOverlayPayload | null): (StreamDaySummary | undefined)[] => {
  if (!payload) {
    return []
  }

  const summaryMap = new Map(payload.daySummaries.map((summary) => [summary.dayNumber, summary]))
  return Array.from({ length: payload.latestDayNumber }, (_, index) => summaryMap.get(index + 1))
}

const buildExecutedHistory = (orderedSummaries: (StreamDaySummary | undefined)[]): string => {
  const values: string[] = []

  orderedSummaries.forEach((summary, index) => {
    if (summary?.executedName) {
      values.push(summary.executedName)
      return
    }

    const hasProgressedPastExecution =
      Boolean(summary?.bittenName) ||
      orderedSummaries.slice(index + 1).some((nextSummary) => hasAnyDayData(nextSummary))

    if (hasProgressedPastExecution) {
      values.push('なし')
    }
  })

  return values.join(' > ')
}

const buildBittenHistory = (orderedSummaries: (StreamDaySummary | undefined)[]): string => {
  const values: string[] = []

  orderedSummaries.forEach((summary, index) => {
    if (summary?.bittenName) {
      values.push(summary.bittenName)
      return
    }

    const hasProgressedPastBite = orderedSummaries
      .slice(index + 1)
      .some((nextSummary) => hasAnyDayData(nextSummary))

    if (hasProgressedPastBite) {
      values.push('なし')
    }
  })

  return values.join(' > ')
}

function StreamWindow() {
  const [payload, setPayload] = useState<StreamOverlayPayload | null>(() => readStreamOverlayPayload())

  useEffect(() => {
    document.title = '配信用ミニウィンドウ'

    const handleStorage = (event: StorageEvent): void => {
      if (event.key !== STREAM_OVERLAY_STORAGE_KEY) {
        return
      }
      setPayload(readStreamOverlayPayload())
    }

    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const orderedSummaries = useMemo(() => buildOrderedDaySummaries(payload), [payload])

  const executedHistory = useMemo(
    () => buildExecutedHistory(orderedSummaries),
    [orderedSummaries],
  )

  const bittenHistory = useMemo(
    () => buildBittenHistory(orderedSummaries),
    [orderedSummaries],
  )

  const roleSections = useMemo<StreamRoleSection[]>(() => {
    if (!payload) {
      return ROLE_SECTION_ORDER.map((title) => ({ title, lines: [] }))
    }

    const useRoleGrayscale = Array.isArray(payload.grayscale) && payload.roleGrayscaleByLabel !== undefined
    const groupedByRole = new Map<string, Map<string, string[]>>()

    payload.daySummaries.forEach((summary) => {
      summary.roleResults.forEach((item) => {
        const chunk = formatRoleChunk(item)
        if (!chunk) {
          return
        }

        const roleMap = groupedByRole.get(item.roleLabel) ?? new Map<string, string[]>()
        const actorKey = useRoleGrayscale ? (item.actorId ?? item.actorName) : item.actorName
        const actorChunks = roleMap.get(actorKey) ?? []
        actorChunks.push(chunk)
        roleMap.set(actorKey, actorChunks)
        groupedByRole.set(item.roleLabel, roleMap)
      })
    })

    return ROLE_SECTION_ORDER.map((title) => {
      const roleMap = groupedByRole.get(title)
      const scoredActors = useRoleGrayscale ? payload.roleGrayscaleByLabel?.[title] : undefined
      if (scoredActors) {
        return {
          title,
          lines: scoredActors.map(({ id, name, score }) => {
            const chunks = roleMap?.get(id) ?? roleMap?.get(name) ?? []
            return { key: id, text: `${name}：${chunks.join(' ')}`, score }
          }),
        }
      }
      const actorNames = payload.roleActorsByLabel[title] ?? []
      const actorNameSet = new Set<string>([
        ...actorNames,
        ...(roleMap ? [...roleMap.keys()] : []),
      ])
      const lines = [...actorNameSet].map((actorName) => {
        const chunks = roleMap?.get(actorName) ?? []
        return { key: actorName, text: `${actorName}：${chunks.join(' ')}` }
      })
      return { title, lines }
    })
  }, [payload])

  const roleSectionMap = useMemo(
    () => new Map(roleSections.map((section) => [section.title, section.lines])),
    [roleSections],
  )

  const grayscale = Array.isArray(payload?.grayscale) ? payload.grayscale : null

  return (
    <main className="stream-window">
      <section className={grayscale === null ? 'stream-strip' : 'stream-strip stream-strip--grayscale'}>
        <div className="stream-strip-head">
          <p>{payload ? `${payload.latestDayNumber}日目まで表示中` : '本体画面の入力待ち'}</p>
        </div>

        <div className="stream-grid">
          <div className="stream-column">
            <section className="stream-block stream-block--inline">
              <h2>【吊り】</h2>
              <p>{executedHistory}</p>
            </section>

            <section className="stream-block">
              <h2>【占い師】</h2>
              {(roleSectionMap.get('占い師')?.length ?? 0) > 0 ? (
                <div className="stream-lines">
                  {roleSectionMap.get('占い師')!.map((line) => (
                    <RoleLine key={line.key} line={line} />
                  ))}
                </div>
              ) : (
                <div className="stream-lines stream-lines--empty">
                  <p>&nbsp;</p>
                </div>
              )}
            </section>

            <section className="stream-block">
              <h2>【騎士】</h2>
              {(roleSectionMap.get('騎士')?.length ?? 0) > 0 ? (
                <div className="stream-lines">
                  {roleSectionMap.get('騎士')!.map((line) => (
                    <RoleLine key={line.key} line={line} />
                  ))}
                </div>
              ) : (
                <div className="stream-lines stream-lines--empty">
                  <p>&nbsp;</p>
                </div>
              )}
            </section>
          </div>

          <div className="stream-column">
            <section className="stream-block stream-block--inline">
              <h2>【噛み】</h2>
              <p>{bittenHistory}</p>
            </section>

            <section className="stream-block">
              <h2>【霊媒師】</h2>
              {(roleSectionMap.get('霊媒師')?.length ?? 0) > 0 ? (
                <div className="stream-lines">
                  {roleSectionMap.get('霊媒師')!.map((line) => (
                    <RoleLine key={line.key} line={line} />
                  ))}
                </div>
              ) : (
                <div className="stream-lines stream-lines--empty">
                  <p>&nbsp;</p>
                </div>
              )}
            </section>

            <section className="stream-block stream-block--inline">
              <h2>【コメント】</h2>
              <p>{payload?.comment ?? ''}</p>
            </section>
          </div>
        </div>
        {grayscale !== null && <StreamGrayscale participants={grayscale} /> }
      </section>
    </main>
  )
}

export default StreamWindow
