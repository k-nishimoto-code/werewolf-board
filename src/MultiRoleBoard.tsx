import { Fragment, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import {
  abilityTime, addLifeEvent, addJudgmentCandidate, createClaim, createDefinition, eventOrder, instantiatePreset, setQuickLifeEvent, replaceLifeEvent, multiSelfRoleOptions,
  claimHasDetails, discardEmptyWithdrawnClaims, emptyFinding, findingArray, findingsForDay, hasFinding, judgmentText, lifeAt, lifeLabels, lifeTimings, moveLifeEvent, presetRoles, PRESET_KEY, removeMultiClaim, removeRoleDefinition,
  readPresets, roleTemplates,
  type Claim, type Finding, type Judgment, type LifeEvent, type LifeKind, type MultiRoleBoard as Board,
  type Preset, type RoleDefinition, type RoleKind, type Timing,
} from './multiRole'
import './MultiRoleBoard.css'

type Player = { id: string; name: string }
type Props = { board: Board; players: Player[]; update: Dispatch<SetStateAction<Board>> }

function PlayerSelect({ players, value, onChange, label, eligible, disabled, blankLabel = '未選択' }: {
  players: Player[]; value: string; onChange: (id: string) => void; label: string;
  eligible?: ReadonlySet<string>; disabled?: boolean; blankLabel?: string;
}) {
  return (
    <select aria-label={label} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
      <option value="">{blankLabel}</option>
      {players.filter(player => player.id === value || !eligible || eligible.has(player.id)).map(player => (
        <option key={player.id} value={player.id}>
          {player.name}{eligible && !eligible.has(player.id) ? '（対象外・要確認）' : ''}
        </option>
      ))}
    </select>
  )
}

function TargetList({ players, ids, eligible, label, onChange, disabled }: {
  players: Player[]; ids: string[]; eligible?: ReadonlySet<string>; label: string;
  onChange: (ids: string[]) => void; disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false)
  const rows = ids.length ? [...ids, ...(adding ? [''] : [])] : ['']
  return <div className="multi-target-list">
    {rows.map((id, index) => {
      const available = new Set(players.filter(player =>
        player.id === id || ((!eligible || eligible.has(player.id)) && !ids.includes(player.id)),
      ).map(player => player.id))
      if (eligible && id && !eligible.has(id)) available.delete(id)
      return <div className="role-cell" key={id || 'blank'}>
        <PlayerSelect players={players} value={id} label={label + ' ' + (index + 1)}
          eligible={available} disabled={disabled} onChange={next => {
            const updated = [...ids]
            if (id) {
              if (next) updated[index] = next
              else updated.splice(index, 1)
            } else if (next) {
              updated.push(next)
              setAdding(false)
            }
            onChange(updated)
          }} />
        {index === rows.length - 1 && <button type="button" className="btn multi-cell-add" aria-label={label + 'を追加'}
          disabled={disabled || !id || adding || !players.some(p => !ids.includes(p.id) && (!eligible || eligible.has(p.id)))}
          onClick={() => setAdding(true)}>＋</button>}
      </div>
    })}
  </div>
}

function FindingEditor({ finding, role, players, eligible, onChange, disabled, index, children }: {
  finding: Finding; role: RoleDefinition; players: Player[]; eligible: ReadonlySet<string>;
  onChange: (finding: Finding) => void; disabled?: boolean; index: number; children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false)
  const judgment = finding.judgment
  const rules = role.judgment
  if (!rules) return null
  const mark = judgmentText(judgment, role)
  const choose = (next: Judgment | null) => {
    onChange({ ...finding, judgment: next })
    setOpen(false)
  }
  return <div className="role-cell">
    <PlayerSelect players={players} value={finding.targetId} eligible={eligible} label={index ? "判定対象 " + (index + 1) : "判定対象"}
      disabled={disabled} onChange={targetId => onChange({ ...finding, targetId })} />
    {rules.mode === 'free' ? (
      <input className="multi-free-result" aria-label="判定" placeholder="未入力" disabled={disabled}
        value={judgment?.kind === 'text' ? judgment.value : ''}
        onChange={event => {
          const value = event.target.value
          onChange({ ...finding, judgment: value.trim() ? { kind: 'text', value } : null })
        }} />
    ) : (
      <div className="result-picker" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
      }} onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}>
        <button type="button" className={'result-box' + (judgment?.kind === 'candidate' ? ' multi-custom-result' : '')}
          disabled={disabled} aria-label={'判定：' + (mark || '未入力')} aria-expanded={open}
          title={mark || '判定を選ぶ'} onClick={() => setOpen(previous => !previous)}>{mark}</button>
        {open && !disabled && <div className="result-menu">
          <button type="button" className="result-menu-item" aria-label="白" onClick={() => choose({ kind: 'white' })}>○</button>
          <button type="button" className="result-menu-item" aria-label="黒" onClick={() => choose({ kind: 'black' })}>●</button>
          {rules.mode === 'extended' && rules.candidates.map(candidate => (
            <button type="button" className="result-menu-item" key={candidate.id}
              onClick={() => choose({ kind: 'candidate', id: candidate.id })}>{candidate.label}</button>
          ))}
          <button type="button" className="result-menu-item result-menu-item--clear"
            onClick={() => choose(null)}>未入力</button>
        </div>}
      </div>
    )}
    {children}
  </div>
}

function FindingList({ findings, role, players, eligible, onChange, disabled }: {
  findings: Finding[]; role: RoleDefinition; players: Player[]; eligible: ReadonlySet<string>;
  onChange: (findings: Finding[]) => void; disabled?: boolean;
}) {
  const rows = findings.length ? findings : [emptyFinding()]
  return <div className="multi-target-list multi-finding-list">
    {rows.map((finding, index) => {
      const available = new Set([...eligible].filter(id => !rows.some((item, other) => other !== index && item.targetId === id)))
      const canAdd = rows.some(hasFinding) && rows.every(hasFinding) &&
        [...eligible].some(id => !rows.some(item => item.targetId === id))
      return <FindingEditor key={index} index={index} finding={finding} role={role} players={players}
        eligible={available} disabled={disabled} onChange={next => {
          onChange(rows.map((item, other) => other === index ? next : item))
        }}>
        {index > 0 && <button type="button" className="co-delete-box" aria-label={'判定結果 ' + (index + 1) + 'を削除'}
          disabled={disabled} onClick={() => onChange(rows.filter((_, other) => other !== index))}>×</button>}
        {index === rows.length - 1 && <button type="button" className="btn multi-cell-add" aria-label="判定結果を追加"
          disabled={disabled || !canAdd} onClick={() => onChange([...rows, emptyFinding()])}>＋</button>}
      </FindingEditor>
    })}
  </div>
}

function LifeQuickEditor({ day, kind, board, players, update, invalid }: Props & {
  day: number; kind: 'execution' | 'death'; invalid: ReadonlySet<string>;
}) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const events = board.events.filter(event => event.day === day && event.kind === kind)
  const none = board.noEvents[day]?.includes(kind)
  const rows = events.length ? [...events, ...(adding ? [null] : [])] : [null]
  const label = kind === 'execution' ? '吊り' : '死亡'
  const change = (id: string | null, value: string) => {
    const next = setQuickLifeEvent(board, day, kind, id, value.startsWith('player:') ? value.slice(7) : '', value === 'none')
    if (!next) {
      setError('この時点では既に死亡しています。生死イベントをご確認ください。')
      return
    }
    setError('')
    if (!id) setAdding(false)
    update(next)
  }
  return <div className="multi-target-list">
    {rows.map((event, index) => <div className="role-cell" key={event?.id ?? 'blank'}>
      <select aria-label={day + '日目 ' + label + ' ' + (index + 1)}
        value={event ? 'player:' + event.playerId : (!events.length && none ? 'none' : '')}
        title={event && invalid.has(event.id) ? '要確認・生死に未反映' : undefined}
        className={event && invalid.has(event.id) ? 'multi-warning' : undefined}
        onChange={e => change(event?.id ?? null, e.target.value)}>
        <option value="">未入力</option>
        {events.length <= 1 && <option value="none">なし</option>}
        {players.map(player => <option key={player.id} value={'player:' + player.id}>{player.name}</option>)}
      </select>
      {index === rows.length - 1 && <button type="button" className="btn multi-cell-add"
        aria-label={day + '日目 ' + label + 'を追加'} disabled={!event || adding}
        onClick={() => setAdding(true)}>＋</button>}
    </div>)}
    {error && <small role="alert" className="multi-warning">{error}</small>}
    {events.some(event => invalid.has(event.id)) && <small className="multi-warning">要確認</small>}
  </div>
}
const eventTimingNames: Record<Timing, string> = {
  beforeVote: '昼（投票前）', afterVote: '昼（投票後）',
  beforeAbility: '夜（役職行動前）', afterAbility: '夜（役職行動後）',
}
const eventKindNames: Record<LifeKind, string> = {
  ...lifeLabels, execution: '吊り', dayDeath: '昼死亡',
}

function LifeSpecialEditor({ day, board, players, update, invalid }: Props & { day: number; invalid: Set<string> }) {
  const [open, setOpen] = useState(false)
  const events = board.events.filter(event => event.day === day).sort((left, right) => eventOrder(left) - eventOrder(right))
  const special = events.filter(event => event.kind === 'dayDeath' || event.kind === 'revival')
  const names = new Map(players.map(player => [player.id, player.name]))
  const needsReview = events.some(event => invalid.has(event.id))
  return <div className="multi-special-summary">
    {special.map(event => <div key={event.id}>{eventKindNames[event.kind]}：{names.get(event.playerId)}</div>)}
    <button type="button" className="btn multi-special-button" aria-label={day + '日目 特殊イベント'}
      onClick={() => setOpen(true)}>{special.length ? '編集' : '＋特殊イベント'}</button>
    {needsReview && <small className="multi-warning">要確認</small>}
    {open && <LifeEventDialog day={day} board={board} players={players} update={update}
      invalid={invalid} close={() => setOpen(false)} />}
  </div>
}

function LifeEventDialog({ day, board, players, update, invalid, close }: Props & {
  day: number; invalid: Set<string>; close: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [kind, setKind] = useState<LifeKind>('dayDeath')
  const [timing, setTiming] = useState<Timing>('beforeVote')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const events = board.events.filter(event => event.day === day).sort((left, right) => eventOrder(left) - eventOrder(right))
  const special = events.filter(event => event.kind === 'dayDeath' || event.kind === 'revival')
  const names = new Map(players.map(player => [player.id, player.name]))
  const reset = () => {
    setEditing(null)
    setKind('dayDeath')
    setTiming('beforeVote')
    setTarget('')
    setError('')
  }
  const edit = (event: LifeEvent) => {
    setEditing(event.id)
    setKind(event.kind)
    setTiming(event.timing)
    setTarget(event.playerId)
    setError('')
  }
  const save = () => {
    const event = { id: editing ?? crypto.randomUUID(), day, kind, timing, playerId: target }
    const next = editing ? replaceLifeEvent(board, event) : addLifeEvent(board, event)
    if (!next) {
      setError(kind === 'revival' ? 'この時点では生存しています。タイミングを確認してください。'
        : 'この時点ですでに死亡しています。タイミングを確認してください。')
      return
    }
    update(next)
    reset()
  }
  const remove = (id: string) => {
    update(previous => ({ ...previous, events: previous.events.filter(item => item.id !== id) }))
    if (editing === id) reset()
  }

  return <div className="modal-backdrop" onClick={close}>
    <div className="modal multi-life-modal" role="dialog" aria-modal="true"
      aria-label={day + '日目 特殊イベント'} onClick={event => event.stopPropagation()}
      onKeyDown={event => { if (event.key === 'Escape') close() }}>
      <h3>{day}日目の特殊イベント</h3>
      <p className="multi-dialog-note">昼の死亡や蘇生を記録します。通常の吊り・夜の死亡は盤面で入力できます。</p>
      <div className="multi-event-form">
        <label>何が起きた？
          <select aria-label="生死イベントの種類" value={kind} disabled={!!editing} onChange={event => {
            const next = event.target.value as LifeKind
            setKind(next)
            setTiming(lifeTimings[next][0])
            setError('')
          }}>
            {editing
              ? <option value={kind}>{eventKindNames[kind]}</option>
              : <><option value="dayDeath">昼の死亡</option><option value="revival">蘇生</option></>}
          </select>
        </label>
        <label>誰に？
          <PlayerSelect players={players} value={target} onChange={value => { setTarget(value); setError('') }}
            label="生死イベントの対象" />
        </label>
        <label>いつ？
          <select aria-label="生死イベントのタイミング" value={timing} onChange={event => {
            setTiming(event.target.value as Timing)
            setError('')
          }}>
            {lifeTimings[kind].map(value => <option key={value} value={value}>{eventTimingNames[value]}</option>)}
          </select>
        </label>
        <div className="multi-inline">
          <button type="button" className="btn btn--primary" disabled={!target} onClick={save}>{editing ? '変更を保存' : '＋追加'}</button>
          {editing && <button type="button" className="btn" onClick={reset}>編集をやめる</button>}
        </div>
      </div>
      {error && <p role="alert" className="multi-warning">{error}</p>}
      <section className="multi-special-list">
        <h4>登録済みの特殊イベント</h4>
        {special.length === 0 ? <p className="multi-dialog-note">まだありません。</p> : <ul className="multi-events">
          {special.map(event => <li key={event.id}>
            <span>{eventKindNames[event.kind]}：{names.get(event.playerId)} · {eventTimingNames[event.timing]}</span>
            {invalid.has(event.id) && <strong className="multi-warning">要確認・生死に未反映</strong>}
            <button type="button" className="btn" onClick={() => edit(event)}>編集</button>
            <button type="button" className="btn" onClick={() => remove(event.id)}>削除</button>
          </li>)}
        </ul>}
      </section>
      <details className="multi-order-details">
        <summary>同じ時点の前後関係を調整・すべての生死を確認</summary>
        <p className="multi-dialog-note">同じ時点で死亡と蘇生が続いた場合などに、↑・↓で正しい順番へ並べ替えます。通常の吊り・死亡もここで確認できます。</p>
        {events.length === 0 ? <p className="multi-dialog-note">イベントはまだありません。</p> : <ol className="multi-events" aria-label="時系列">
          {events.map((event, index) => <li key={event.id}>
            <span>{eventTimingNames[event.timing]}：{eventKindNames[event.kind]}・{names.get(event.playerId)}</span>
            {invalid.has(event.id) && <strong className="multi-warning">要確認・生死に未反映</strong>}
            <button type="button" className="btn" aria-label="イベントを上へ"
              disabled={events[index - 1]?.timing !== event.timing}
              onClick={() => update(previous => moveLifeEvent(previous, event.id, -1))}>↑</button>
            <button type="button" className="btn" aria-label="イベントを下へ"
              disabled={events[index + 1]?.timing !== event.timing}
              onClick={() => update(previous => moveLifeEvent(previous, event.id, 1))}>↓</button>
            <button type="button" className="btn" onClick={() => edit(event)}>編集</button>
            <button type="button" className="btn" onClick={() => remove(event.id)}>削除</button>
          </li>)}
        </ol>}
      </details>
      <div className="modal-actions"><button type="button" className="btn" onClick={close}>閉じる</button></div>
    </div>
  </div>
}
function AdditionalCandidates({ role, judgments, change }: {
  role: RoleDefinition; judgments: readonly (Judgment | null)[];
  change: (role: RoleDefinition) => void;
}) {
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const rules = role.judgment
  if (!rules || rules.mode !== 'extended') return null
  const close = () => {
    setAdding(false)
    setLabel('')
    setError('')
  }
  return <div className="multi-candidate-editor">
    <div className="multi-candidate-list">
      {rules.candidates.map(candidate => {
        const locked = judgments.some(value => value?.kind === 'candidate' && value.id === candidate.id)
        return <span key={candidate.id} className="multi-candidate-chip">
          {candidate.label}
          <button type="button" className="btn" aria-label={candidate.label + 'を削除'} disabled={locked}
            title={locked ? '判定に使用済みのため削除できません' : '候補を削除'}
            onClick={() => change({ ...role, judgment: { ...rules, candidates: rules.candidates.filter(item => item.id !== candidate.id) } })}>×</button>
        </span>
      })}
      {!adding && <button type="button" className="btn multi-candidate-add" aria-label="判定候補を追加"
        title="判定候補を追加" onClick={() => setAdding(true)}>＋</button>}
    </div>
    {adding && <form className="multi-candidate-form" onSubmit={event => {
      event.preventDefault()
      const next = addJudgmentCandidate(role, label)
      if (!next) {
        setError('空欄・既存の判定・重複する候補は追加できません。')
        return
      }
      change(next)
      close()
    }}>
      <input name="candidate" aria-label="追加判定候補" placeholder="例：狐"
        autoFocus value={label} onChange={event => { setLabel(event.target.value); setError('') }}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }} />
      <button className="btn btn--primary" type="submit" disabled={!label.trim()}>確定</button>
      <button className="btn" type="button" onClick={close}>キャンセル</button>
      {error && <small className="multi-warning" role="alert">{error}</small>}
    </form>}
  </div>
}
function RoleSettings({ board, update, close }: Pick<Props, 'board' | 'update'> & { close: () => void }) {
  const [kind, setKind] = useState<RoleKind>('seer')
  const [name, setName] = useState('')
  const [presetName, setPresetName] = useState('')
  const [roleHelp, setRoleHelp] = useState(false)
  const [selectedPreset, setSelectedPreset] = useState('')
  const [notice, setNotice] = useState('')
  const [presetState, setPresetState] = useState(() => {
    try { return { presets: readPresets(localStorage.getItem(PRESET_KEY)), failed: false } }
    catch { return { presets: [] as Preset[], failed: true } }
  })
  const { presets, failed } = presetState
  const change = (definition: RoleDefinition) => update(previous => ({
    ...previous, roleDefinitions: previous.roleDefinitions.map(item => item.id === definition.id ? definition : item),
  }))
  const order = (index: number, delta: number) => update(previous => {
    const roleDefinitions = [...previous.roleDefinitions]
    const [role] = roleDefinitions.splice(index, 1)
    roleDefinitions.splice(index + delta, 0, role)
    return { ...previous, roleDefinitions }
  })
  const persist = (items: Preset[]) => {
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify({ version: 1, presets: items }))
      setPresetState({ presets: items, failed: false })
      setNotice('プリセットを更新しました。')
    } catch {
      setNotice('プリセットを保存できませんでした。')
    }
  }
  return <div className="modal-backdrop" onClick={close}>
    <div className="modal multi-role-settings" role="dialog" aria-modal="true" aria-label="役職・プリセット" onClick={event => event.stopPropagation()}>
      <h3>役職・プリセット</h3>
      <div className="multi-inline multi-role-add">
        <select aria-label="役職テンプレート" value={kind} onChange={event => setKind(event.target.value as RoleKind)}>
          {Object.entries(roleTemplates).map(([id, label]) => <option key={id} value={id}>{label}型</option>)}
        </select>
        <input aria-label="追加する役職名" placeholder={roleTemplates[kind]} value={name} onChange={event => setName(event.target.value)} />
        <button type="button" className="btn" onClick={() => {
          const role = createDefinition(kind, name.trim() || roleTemplates[kind])
          update(previous => ({ ...previous, roleDefinitions: [...previous.roleDefinitions, role] }))
          setName('')
        }}>＋役職を追加</button>
        <button type="button" className="btn multi-role-help-button"
          aria-expanded={roleHelp} aria-controls="multi-role-help"
          onClick={() => setRoleHelp(previous => !previous)}>？ 役職型の説明</button>
      </div>
      {roleHelp && <div id="multi-role-help" className="multi-role-help" role="region" aria-label="役職型の説明">
        <p>役職型は盤面で何を記録するかの分類です。ゲームごとの特殊能力やルールを自動処理するものではありません。</p>
        <dl>
          <dt>占い師型</dt><dd>当時生存していた対象者と判定結果を日ごとに記録。例：占い師・賢者。</dd>
          <dt>霊媒師型</dt><dd>当時死亡していた対象者と判定結果を日ごとに記録。例：霊媒師。</dd>
          <dt>騎士型</dt><dd>夜の行動対象者を記録。複数人も可。例：騎士・罠師・暗殺者。</dd>
          <dt>共有者型</dt><dd>CO者が主張する相方を記録。複数人も可。例：共有者。</dd>
          <dt>パン屋型</dt><dd>CO者のみを記録し、日別の対象や結果は入力しない。例：パン屋・猫又。</dd>
        </dl>
        <p>占い師型・霊媒師型の判定は「黒／白」「黒／白＋追加候補」「自由入力」から選べます。</p>
      </div>}
      <div className="multi-role-definitions">
        {board.roleDefinitions.map((role, index) => {
          const claims = board.claims.filter(claim => claim.roleId === role.id)
          const used = claims.length > 0
          const emptyWithdrawnCount = claims.filter(claim => claim.withdrawn && !claimHasDetails(claim)).length
          const judgments = claims.flatMap(claim => claim.kind === 'seer' || claim.kind === 'medium'
            ? Object.values(claim.findings).flatMap(findingArray).map(finding => finding.judgment).filter(Boolean) : [])
          const rules = role.judgment
          return <fieldset key={role.id}>
            <legend>{role.name}</legend>
            <div className="multi-inline multi-role-edit">
              <input aria-label="役職名" defaultValue={role.name}
                onChange={event => {
                  const name = event.currentTarget.value.trim()
                  if (name && name !== role.name) change({ ...role, name })
                }}
                onBlur={event => {
                  const name = event.currentTarget.value.trim() || role.name
                  event.currentTarget.value = name
                  if (name !== role.name) change({ ...role, name })
                }} />
              <select aria-label="役職型" disabled={used} value={role.kind} onChange={event => {
                change({ ...createDefinition(event.target.value as RoleKind, role.name), id: role.id })
              }}>
                {Object.entries(roleTemplates).map(([id, label]) => <option key={id} value={id}>{label}型</option>)}
              </select>
              <button type="button" className="btn" aria-label="役職を上へ" disabled={!index} onClick={() => order(index, -1)}>↑</button>
              <button type="button" className="btn" aria-label="役職を下へ" disabled={index === board.roleDefinitions.length - 1} onClick={() => order(index, 1)}>↓</button>
              <button type="button" className="btn" disabled={used}
                onClick={() => update(previous => removeRoleDefinition(previous, role.id))}>削除</button>
            </div>
            {rules && <div className="multi-candidates">
              <select aria-label="判定方式" value={rules.mode} disabled={judgments.length > 0}
                onChange={event => change({ ...role, judgment: { ...rules, mode: event.target.value as typeof rules.mode } })}>
                <option value="default">黒／白</option>
                <option value="extended">黒／白＋追加候補</option>
                <option value="free">自由入力</option>
              </select>
              {rules.mode === 'extended' && <AdditionalCandidates role={role} judgments={judgments} change={change} />}
            </div>}
            {used && <small>CO履歴がある役職の型変更・削除はできません。</small>}
            {emptyWithdrawnCount > 0 && <button type="button" className="btn" onClick={() => {
              if (!window.confirm('対象や結果が未入力の撤回済みCO ' + emptyWithdrawnCount + '件を完全に削除しますか？入力済みの記録は残ります。')) return
              update(previous => discardEmptyWithdrawnClaims(previous, role.id))
            }}>未記録の撤回COを完全削除（{emptyWithdrawnCount}件）</button>}
          </fieldset>
        })}
      </div>
      <div className="multi-inline">
        <input aria-label="プリセット名" placeholder="プリセット名" value={presetName} onChange={event => setPresetName(event.target.value)} />
        <button type="button" className="btn" disabled={failed || !presetName.trim()} onClick={() => {
          const name = presetName.trim()
          if (presets.some(item => item.name === name) && !window.confirm('同名のプリセットを上書きしますか？')) return
          persist([...presets.filter(item => item.name !== name), { name, roles: presetRoles(board.roleDefinitions) }])
          setSelectedPreset(name)
        }}>構成を保存</button>
        <select aria-label="保存済みプリセット" value={selectedPreset} onChange={event => setSelectedPreset(event.target.value)}>
          <option value="">未選択</option>
          {presets.map(preset => <option key={preset.name}>{preset.name}</option>)}
        </select>
        <button type="button" className="btn" disabled={!selectedPreset || board.claims.length > 0} onClick={() => {
          const preset = presets.find(item => item.name === selectedPreset)
          if (!preset) return
          const roleDefinitions = instantiatePreset(preset)
          update(previous => ({ ...previous, roleDefinitions }))
          setNotice('対戦にプリセットを適用しました。')
        }}>対戦に適用</button>
        <button type="button" className="btn" disabled={!selectedPreset} onClick={() => {
          if (!window.confirm('選択したプリセットを削除しますか？')) return
          persist(presets.filter(item => item.name !== selectedPreset))
          setSelectedPreset('')
        }}>削除</button>
      </div>
      {board.claims.length > 0 && <small>CO履歴がある対戦にはプリセットで一括置換できません。</small>}
      {(failed || notice) && <p role="status">{failed ? 'プリセットを読み込めませんでした。' : notice}</p>}
      <div className="modal-actions"><button type="button" className="btn" onClick={close}>閉じる</button></div>
    </div>
  </div>
}

function MultiSelfRolePicker({ board, update }: Pick<Props, 'board' | 'update'>) {
  const [custom, setCustom] = useState(false)
  const [draft, setDraft] = useState('')
  const options = multiSelfRoleOptions(board)
  const close = () => { setCustom(false); setDraft('') }
  const choose = (value: string) => {
    if (value === 'custom') {
      setDraft('')
      setCustom(true)
    } else {
      update(previous => ({ ...previous, selfRole: value.slice('role:'.length) }))
      close()
    }
  }
  return <div className="self-role-selector multi-self-role-selector">
    <label htmlFor="self-role-select">自分の役職</label>
    <select id="self-role-select" value={custom ? 'custom' : 'role:' + board.selfRole}
      onChange={event => choose(event.target.value)}>
      {options.map(name => <option key={name} value={'role:' + name}>{name}</option>)}
      <option value="custom">その他（自由入力）</option>
    </select>
    {custom && <form className="multi-self-role-form" onSubmit={event => {
      event.preventDefault()
      const name = draft.trim()
      if (!name) return
      update(previous => ({ ...previous, selfRole: name }))
      close()
    }}>
      <input aria-label="自分の役職（自由入力）" placeholder="例：妖狐" autoFocus
        value={draft} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }} />
      <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>確定</button>
      <button type="button" className="btn" onClick={close}>取消</button>
    </form>}
  </div>
}
function MultiRoleBoard({ board, players, update }: Props) {
  const [settings, setSettings] = useState(false)
  const [draftCounts, setDraftCounts] = useState<Record<string, number>>({})
  const dayNumbers = Array.from({ length: board.dayCount }, (_, index) => index + 1)
  const invalid = useMemo(() => lifeAt(board.events).invalid, [board.events])
  const snapshots = useMemo(() => {
    const ids = players.map(player => player.id)
    return Array.from({ length: board.dayCount + 1 }, (_, day) => {
      const dead = lifeAt(board.events, abilityTime(day)).dead
      return { dead, alive: new Set(ids.filter(id => !dead.has(id))) }
    })
  }, [board.events, board.dayCount, players])
  const saveClaim = (claim: Claim) => update(previous => ({
    ...previous, claims: previous.claims.map(item => item.id === claim.id ? claim : item),
  }))
  return <section className="board multi-board">
    <div className="board-header">
      <h1>盤面整理表</h1>
      <div className="multi-inline multi-board-actions">
        <MultiSelfRolePicker board={board} update={update} />
        <button type="button" className="btn" onClick={() => setSettings(true)}>役職・プリセット</button>
      </div>
    </div>
    <div className="table-wrap">
      <table className="multi-board-table">
        <thead><tr><th>項目</th><th></th>{dayNumbers.map(day => <th key={day}>{day}日目</th>)}</tr></thead>
        <tbody>
          {(['execution', 'death'] as const).map(kind => <tr key={kind}>
            <th>{kind === 'execution' ? '吊り' : '死亡'}</th>
            <td className="placeholder-cell">-</td>
            {dayNumbers.map(day => <td key={day}>
              <LifeQuickEditor day={day} kind={kind} board={board} players={players} update={update} invalid={invalid} />
            </td>)}
          </tr>)}
          <tr className="multi-life-special-row">
            <th>特殊イベント</th><td className="placeholder-cell">-</td>
            {dayNumbers.map(day => <td key={day}>
              <LifeSpecialEditor day={day} board={board} players={players} update={update} invalid={invalid} />
            </td>)}
          </tr>
          <tr className="spacer-row"><th colSpan={board.dayCount + 2} aria-hidden="true">&nbsp;</th></tr>
          {board.roleDefinitions.map(role => {
            const claims = board.claims.filter(claim => claim.roleId === role.id)
            const current = claims.filter(claim => !claim.withdrawn)
            const assigned = new Set(current.map(claim => claim.playerId))
            const draftCount = Math.max(current.length ? 0 : 1, draftCounts[role.id] ?? 0)
            const rows: (Claim | null)[] = [...current, ...Array<null>(draftCount).fill(null)]
            function changeActor(claim: Claim | null, playerId: string) {
              if (claim?.playerId === playerId || (playerId && assigned.has(playerId))) return
              if (!claim) {
                if (!playerId) return
                const next = createClaim(role, playerId)
                update(previous => ({ ...previous, claims: [...previous.claims, next] }))
                setDraftCounts(previous => ({ ...previous, [role.id]: Math.max(0, draftCount - 1) }))
                return
              }
              if (!playerId) {
                saveClaim({ ...claim, withdrawn: true })
                return
              }
              if (!claimHasDetails(claim)) {
                saveClaim({ ...claim, playerId })
                return
              }
              if (!window.confirm('判定・対象者などの記録があります。元の記録を保存したまま、新しいCOを登録しますか？')) return
              const next = createClaim(role, playerId)
              update(previous => ({
                ...previous, claims: [...previous.claims.map(item => item.id === claim.id ? { ...item, withdrawn: true } : item), next],
              }))
            }
            return <Fragment key={role.id}>
              {rows.map((claim, index) => <tr key={claim?.id ?? 'blank-' + index}>
                <th>
                  <div className="role-header-main">
                    <span>{role.name}{index ? ' ' + (index + 1) : ''}</span>
                    {index === 0 && <button type="button" className="btn co-add-btn"
                      onClick={() => setDraftCounts(previous => ({ ...previous, [role.id]: draftCount + 1 }))}>COを追加</button>}
                  </div>
                </th>
                <td>
                  <div className="role-co-cell">
                    <PlayerSelect players={players.filter(player => player.id === claim?.playerId || !assigned.has(player.id))}
                      value={claim?.playerId ?? ''} label={role.name + 'のCO者' + (index ? ' ' + (index + 1) : '')}
                      blankLabel="COなし" onChange={id => changeActor(claim, id)} />
                    <button type="button" className="co-delete-box"
                      aria-label={claim ? (claimHasDetails(claim) ? 'COを撤回' : 'COを完全削除') : '空のCO行を削除'}
                      title={claim ? (claimHasDetails(claim) ? 'COを撤回（元の記録は保持）' : '未記録のCOを完全に削除') : '空行を削除'}
                      disabled={!claim && rows.length === 1}
                      onClick={() => {
                        if (claim) update(previous => removeMultiClaim(previous, claim.id))
                        else setDraftCounts(previous => ({ ...previous, [role.id]: Math.max(0, draftCount - 1) }))
                      }}>×</button>
                  </div>
                </td>
                {role.kind === 'partner' ? <td colSpan={board.dayCount}>
                  <div className="multi-partner-input">
                    <TargetList players={players.filter(player => player.id !== claim?.playerId)}
                      ids={claim?.kind === 'partner' ? claim.partners : []} disabled={!claim}
                      label="主張する相方" onChange={partners => {
                        if (claim?.kind === 'partner') saveClaim({ ...claim, partners })
                      }} />
                  </div>
                </td> : role.kind === 'claim' ? <td colSpan={board.dayCount} /> : dayNumbers.map(day => {
                  if (role.kind === 'guard') return <td key={day}>
                    <TargetList players={players} ids={claim?.kind === 'guard' ? claim.targets[day] ?? [] : []}
                      eligible={snapshots[day].alive} label="夜の対象" disabled={!claim} onChange={ids => {
                        if (claim?.kind === 'guard') saveClaim({ ...claim, targets: { ...claim.targets, [day]: ids } })
                      }} />
                  </td>
                  const currentClaim = claim?.kind === 'seer' || claim?.kind === 'medium' ? claim : null
                  const findings = currentClaim ? findingsForDay(currentClaim, day, board.events) : [emptyFinding()]
                  return <td key={day}>
                    <FindingList findings={findings} role={role} players={players} disabled={!currentClaim}
                      eligible={role.kind === 'seer' ? snapshots[day - 1].alive : snapshots[day - 1].dead}
                      onChange={next => {
                        if (currentClaim) saveClaim({ ...currentClaim, findings: { ...currentClaim.findings, [day]: next } })
                      }} />
                  </td>
                })}
              </tr>)}
            </Fragment>
          })}
        </tbody>
      </table>
    </div>
    {settings && <RoleSettings board={board} update={update} close={() => setSettings(false)} />}
  </section>
}

export default MultiRoleBoard
