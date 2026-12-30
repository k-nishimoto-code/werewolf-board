import { useLayoutEffect, useRef } from 'react'
import StreamGrayscale from './StreamGrayscale'
import { limitMultiStream, MULTI_STREAM_STATUS_KEY, streamHistory, type MultiStreamData } from './multiStreamProjection'
import './MultiRoleStream.css'

export default function MultiRoleStream({ source }: { source: MultiStreamData }) {
  const viewport = useRef<HTMLElement>(null)
  const variants = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = viewport.current
    const container = variants.current
    if (!root || !container) return
    const candidates = [...container.children] as HTMLElement[]
    const fit = () => {
      const index = candidates.findIndex(candidate => candidate.scrollHeight <= root.clientHeight && candidate.scrollWidth <= root.clientWidth)
      const visible = candidates[index < 0 ? candidates.length - 1 : index]
      for (const candidate of candidates) candidate.toggleAttribute('data-visible', candidate === visible)
      try {
        localStorage.setItem(MULTI_STREAM_STATUS_KEY, JSON.stringify({
          revision: source.revision, omitted: Number(visible.dataset.omitted),
        }))
      } catch { /* The view remains readable if storage is unavailable. */ }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(root)
    document.fonts?.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    }
  }, [source])

  return <main className="stream-window multi-stream" ref={viewport}>
    <div className="multi-stream-variants" ref={variants}>
      {Array.from({ length: 10 }, (_, level) => {
        const { data, omitted } = limitMultiStream(source, level)
        const hiddenRoles = source.roles.length - data.roles.length
        const hiddenClaims = source.roles.reduce((count, role) => count + role.actors.length, 0)
          - data.roles.reduce((count, role) => count + role.actors.length, 0)
        const execution = streamHistory(data.days, 'execution')
        const death = streamHistory(data.days, 'death')
        const timed = data.days.flatMap(day => [
          ...(day.daytime.length ? [{ key: 'day-' + day.day, label: day.day + '日 昼の死亡', names: day.daytime }] : []),
          ...(day.revival.length ? [{ key: 'revival-' + day.day, label: day.day + '日 蘇生', names: day.revival }] : []),
        ])
        return <section className="multi-stream-content" key={level} data-omitted={omitted}>
          <p className="multi-stream-heading">{data.latestDay}日目まで表示中
            {omitted > 0 && <strong>・一部省略（{omitted}件{hiddenRoles > 0 && '、役職' + hiddenRoles + '欄'}{hiddenClaims > 0 && '、CO' + hiddenClaims + '人'}）</strong>}
          </p>
          {level < 9 && <div className="multi-stream-histories">
            <p><strong>【処刑】</strong>{execution}</p>
            <p><strong>【死亡】</strong>{death}</p>
            {timed.map(item => <p key={item.key}><strong>【{item.label}】</strong>{item.names.join('、')}</p>)}
            {data.comment && <p><strong>【コメント】</strong>{data.comment}</p>}
          </div>}
          {data.roles.length > 0 && <div className="multi-stream-roles">
            {data.roles.map(role => <section key={role.id} className="multi-stream-role">
              <h2>【{role.name}】</h2>
              {role.actors.map(actor => <p key={actor.id}>
                {actor.details[0]?.day === 0
                  ? actor.details[0].text
                  : actor.name + (actor.details.length > 0 ? '：' + actor.details.map(item => item.text).join(' → ') : '')}
              </p>)}
            </section>)}
          </div>}
          {data.grayscale && <StreamGrayscale participants={data.grayscale} />}
        </section>
      })}
    </div>
  </main>
}
