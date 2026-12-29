import { type CSSProperties } from 'react'
import { groupStreamGrayscale, grayscaleColors, type StreamGrayscaleParticipant } from './grayscale'

type Props = {
  participants: readonly StreamGrayscaleParticipant[]
}

function StreamGrayscale({ participants }: Props) {
  const groups = groupStreamGrayscale(participants)

  return (
    <section className="stream-grayscale" aria-label="グレースケール">
      <div className="stream-grayscale-heading">
        <h2>【グレースケール】</h2>
        <span>黒寄り</span>
        <span className="stream-grayscale-axis" aria-hidden="true" />
        <span>白寄り</span>
      </div>
      {groups.length === 0 ? (
        <p className="stream-grayscale-empty">表示対象者なし</p>
      ) : (
        <div className="stream-grayscale-groups">
          {groups.map(({ score, participants: members }) => {
            const { background, foreground } = grayscaleColors(score)
            const style = {
              '--gray-bg': background,
              '--gray-fg': foreground,
              flexGrow: members.length,
            } as CSSProperties
            return (
              <div className="stream-grayscale-group" key={score} style={style} aria-label={`評価 ${score}`} data-score={score}>
                <span className="stream-grayscale-score">{score}</span>
                <div className="stream-grayscale-members">
                  {members.map(({ id, name }) => (
                    <span className="stream-grayscale-name" key={id} title={name}>{name}</span>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default StreamGrayscale
