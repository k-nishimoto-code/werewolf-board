import test from 'node:test'
import assert from 'node:assert/strict'
import {
  abilityTime, addLifeEvent, addJudgmentCandidate, copyStandardBoard, createClaim, createDefinition, instantiatePreset,
  claimHasDetails, discardEmptyWithdrawnClaims, removeMultiClaim, removeRoleDefinition, findingArray, findingsForDay, judgmentText, lifeAt, moveLifeEvent, presetRoles, readPresets, referencesPlayer, runoffKey, setQuickLifeEvent, replaceLifeEvent, multiSelfRoleOptions, safeSelfRoleFileName, normalizeMultiRoleDays,
  validateMultiRoleBoard, voteTime,
} from '../src/multiRole.ts'
import { limitMultiStream, projectMultiStream, streamHistory } from '../src/multiStreamProjection.ts'

const players = Array.from({ length: 13 }, (_, index) => ({
  id: String(index + 1), name: (index + 1) + '.参加者', score: 5, note: 'private-note',
}))
const ids = new Set(players.map(player => player.id))
const blank = () => copyStandardBoard([], { seer: [], medium: [], guard: [] }, [], [], 0)
const event = (id, playerId, day, timing, kind) => ({ id, playerId, day, timing, kind })

test('生死は日と投票・能力の境界で判定し、前夜の対象を翌朝の死亡で変えない', () => {
  const events = [
    event('a', '1', 1, 'afterVote', 'execution'),
    event('b', '2', 1, 'afterAbility', 'death'),
    event('c', '1', 2, 'beforeVote', 'revival'),
    event('d', '2', 2, 'afterVote', 'revival'),
    event('e', '1', 2, 'afterVote', 'dayDeath'),
  ]
  assert.deepEqual([...lifeAt(events, voteTime(1)).dead], [])
  assert.deepEqual([...lifeAt(events, abilityTime(1)).dead], ['1'])
  assert.deepEqual([...lifeAt(events, voteTime(2)).dead], ['2'])
  assert.deepEqual([...lifeAt(events, abilityTime(2)).dead], ['1'])
  assert.deepEqual([...lifeAt(events).dead], ['1'])
})

test('同一タイミングで死亡、蘇生、再死亡を順に適用し、順序訂正で成立しないイベントは保存する', () => {
  let board = blank()
  const first = event('a', '1', 1, 'afterAbility', 'death')
  const revive = event('b', '1', 1, 'afterAbility', 'revival')
  const second = event('c', '1', 1, 'afterAbility', 'death')
  assert.equal(addLifeEvent(board, revive), null)
  board = addLifeEvent(board, first)
  assert.equal(addLifeEvent(board, second), null)
  board = addLifeEvent(board, revive)
  board = addLifeEvent(board, second)
  assert.deepEqual([...lifeAt(board.events).dead], ['1'])
  board = moveLifeEvent(board, 'b', -1)
  assert.deepEqual(board.events.map(item => item.id), ['b', 'a', 'c'])
  assert.deepEqual([...lifeAt(board.events).invalid], ['b', 'c'])
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids), board)
  assert.deepEqual(moveLifeEvent(board, 'b', -1), board)
})

test('初回コピーは通常盤面と独立し、重複COの結果・旧霊媒入力・決戦票を保持する', () => {
  const days = [{ executedId: '2', bittenId: '3' }]
  const tracks = {
    seer: [
      { playerId: '1', results: [{ targetId: '2', result: '黒' }] },
      { playerId: '1', results: [{ targetId: '3', result: '白' }] },
    ],
    medium: [{ playerId: '4', results: [{ targetId: '2', result: '結果なし' }] }],
    guard: [{ playerId: '5', results: [{ targetId: '1', result: '結果なし' }] }],
  }
  const runoff = [{ rounds: [{ candidateIds: ['2', '3'], votes: { 1: '2' } }] }]
  const board = copyStandardBoard(days, tracks, [{ 1: '2' }], runoff, 0)
  assert.deepEqual(board.claims.map(claim => claim.withdrawn), [false, true, false, false])
  assert.equal(board.claims[2].findings[1].targetId, '2')
  assert.deepEqual(board.claims[3].targets[1], ['1'])
  board.votesByDay[0]['1'] = '3'
  board.runoffByDay[0][runoffKey(0, ['3', '2'])].votes['1'] = '3'
  assert.equal(runoff[0].rounds[0].votes['1'], '2')
  assert.equal(tracks.seer[0].results[0].result, '黒')
  assert.equal(referencesPlayer(board, '3'), true)
  assert.equal(referencesPlayer(board, '13'), false)
})

test('役職定義、追加候補、自由文字、複数の相方・夜対象をJSONで区別する', () => {
  const board = blank()
  const seer = createDefinition('seer', '賢者')
  seer.judgment = { mode: 'extended', candidates: [{ id: 'fox', label: '狐' }] }
  const medium = createDefinition('medium', '司祭')
  medium.judgment.mode = 'free'
  const guard = createDefinition('guard')
  const shared = createDefinition('partner')
  const bakery = createDefinition('claim')
  board.roleDefinitions = [seer, medium, guard, shared, bakery]
  board.claims = [
    { ...createClaim(seer, '1'), findings: { 1: { targetId: '2', judgment: { kind: 'candidate', id: 'fox' } } } },
    { ...createClaim(medium, '2'), findings: { 2: { targetId: '3', judgment: { kind: 'text', value: '黒' } } } },
    { ...createClaim(guard, '3'), targets: { 1: ['5', '6'] } },
    { ...createClaim(shared, '4'), partners: ['8'] },
    { ...createClaim(shared, '5'), partners: ['8', '9'] },
    createClaim(bakery, '7'),
  ]
  const loaded = validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids)
  assert.deepEqual(loaded, board)
  assert.equal(judgmentText(board.claims[0].findings[1].judgment, seer), '狐')
  assert.equal(judgmentText(board.claims[1].findings[2].judgment, medium), '黒')
  assert.equal(judgmentText({ kind: 'black' }, seer), '●')
  assert.equal(judgmentText(null, seer), '')
  assert.throws(() => validateMultiRoleBoard({ ...loaded, claims: [...loaded.claims, { ...loaded.claims[0], id: 'duplicate' }] }, ids))
  assert.throws(() => validateMultiRoleBoard({ ...loaded, grayscaleExcludedIds: ['missing'] }, ids))
})

test('プリセットは定義と順序だけを複製し、候補IDと対戦内の定義を独立させる', () => {
  const seer = createDefinition('seer', '賢者')
  seer.judgment = { mode: 'extended', candidates: [{ id: 'fox', label: '狐' }] }
  const roles = [createDefinition('claim', '猫又'), seer]
  const raw = JSON.stringify({ version: 1, presets: [{ name: 'テスト', roles: presetRoles(roles) }] })
  const [preset] = readPresets(raw)
  const applied = instantiatePreset(preset)
  assert.deepEqual(applied.map(role => role.name), ['猫又', '賢者'])
  assert.notEqual(applied[1].id, seer.id)
  assert.notEqual(applied[1].judgment.candidates[0].id, 'fox')
  preset.roles[1].judgment.candidates[0] = '変更'
  assert.equal(applied[1].judgment.candidates[0].label, '狐')
  assert.throws(() => readPresets('{"version":99}'))
})

test('配信は13人、多CO、複数死亡と蘇生を投影し、撤回・メモ・フラグを送らない', () => {
  const board = blank()
  board.roleDefinitions = [createDefinition('partner'), createDefinition('seer'), createDefinition('claim'), createDefinition('guard')]
  const [shared, seer, claim] = board.roleDefinitions
  board.claims = [
    { ...createClaim(seer, '1'), findings: { 2: { targetId: '5', judgment: { kind: 'black' } } } },
    createClaim(seer, '2'), createClaim(seer, '3'),
    { ...createClaim(shared, '4'), partners: ['8'] },
    { ...createClaim(shared, '5'), partners: ['8'] },
    { ...createClaim(claim, '7'), withdrawn: true },
  ]
  board.events = [
    event('a', '9', 1, 'afterVote', 'execution'), event('b', '10', 1, 'afterVote', 'execution'),
    event('c', '11', 1, 'afterAbility', 'death'), event('d', '12', 1, 'afterAbility', 'death'),
    event('e', '10', 2, 'beforeVote', 'revival'), event('f', '12', 2, 'beforeVote', 'revival'),
  ]
  board.noEvents[2] = ['execution']
  board.grayscaleExcludedIds = ['12']
  const roster = players.map(player => player.id === '1' ? { ...player, isSelf: true, score: 10, manualScore: 4 } : player)
  const data = projectMultiStream(board, roster, '公開コメント', true)
  assert.deepEqual(data.roles.map(role => role.name), ['共有者', '占い師'])
  assert.deepEqual(data.roles[0].actors.map(actor => actor.details[0].text), ['4.参加者・8.参加者', '5.参加者・8.参加者'])
  assert.equal(streamHistory(data.days, 'execution'), '9.参加者、10.参加者 → なし')
  assert.equal(streamHistory(data.days, 'death'), '11.参加者、12.参加者')
  assert.deepEqual(data.days.map(day => day.revival), [[], ['10.参加者', '12.参加者']])
  assert.equal(data.grayscale.find(player => player.id === '1').score, 4)
  assert.equal(data.grayscale.some(player => player.id === '5'), true)
  assert.equal(data.grayscale.some(player => player.id === '10'), true)
  assert.equal(data.grayscale.some(player => ['9', '11', '12'].includes(player.id)), false)
  assert.equal(JSON.stringify(data).includes('private-note'), false)
  assert.equal(JSON.stringify(data).includes('manualScore'), false)
  assert.equal(projectMultiStream(board, roster, '', false).grayscale, undefined)
})

test('配信の省略は古い記録を優先し、元の公開データを保持する', () => {
  const board = blank()
  const seer = board.roleDefinitions[0]
  board.claims = [{ ...createClaim(seer, '1'), findings: {
    1: { targetId: '2', judgment: { kind: 'white' } },
    5: { targetId: '3', judgment: { kind: 'black' } },
  } }]
  board.dayCount = 5
  const data = projectMultiStream(board, players, '長い'.repeat(500), true)
  assert.equal(limitMultiStream(data, 0).omitted, 0)
  const compact = limitMultiStream(data, 3)
  assert.equal(compact.data.roles[0].actors[0].details[0].day, 5)
  assert.ok(compact.omitted > 0)
  assert.equal(data.roles[0].actors[0].details.length, 2)
  assert.ok(limitMultiStream(data, 9).omitted > 0)
})


test('直接入力は処刑・死亡・蘇生の順序を保持し、空欄となしを区別する', () => {
  let board = blank()
  board = setQuickLifeEvent(board, 1, 'execution', null, '1')
  const id = board.events[0].id
  board = addLifeEvent(board, event('rev', '1', 1, 'beforeAbility', 'revival'))
  board = setQuickLifeEvent(board, 1, 'death', null, '1')
  assert.deepEqual(board.events.map(item => item.playerId), ['1', '1', '1'])
  assert.equal(setQuickLifeEvent(board, 1, 'death', null, '1'), null)
  board = setQuickLifeEvent(board, 1, 'execution', id, '2')
  assert.equal(board.events[0].id, id)
  assert.equal(board.events[1].id, 'rev')
  assert.deepEqual([...lifeAt(board.events).invalid], ['rev'])
  board = setQuickLifeEvent(board, 1, 'execution', id, '', true)
  assert.deepEqual(board.noEvents[1], ['execution'])
  assert.equal(board.events[0].id, 'rev')
  board = setQuickLifeEvent(board, 1, 'execution', null, '', false)
  assert.deepEqual(board.noEvents[1], [])
  board = setQuickLifeEvent(board, 1, 'execution', null, '3')
  assert.deepEqual(board.noEvents[1], [])
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids), board)
})
test('特殊イベントの編集はIDと同時点の順序を保ち、無効な変更を拒否する', () => {
  const board = blank()
  const a = event('a', '1', 1, 'afterVote', 'execution')
  const b = event('b', '1', 1, 'afterVote', 'revival')
  const c = event('c', '2', 1, 'afterVote', 'dayDeath')
  board.events = [a, b, c]
  assert.equal(replaceLifeEvent(board, { ...b, timing: 'beforeVote' }), null)
  assert.equal(replaceLifeEvent(board, { ...a, timing: 'beforeAbility' }), null)
  assert.equal(replaceLifeEvent(board, { ...c, kind: 'death' }), null)
  const next = replaceLifeEvent(board, { ...c, playerId: '3' })
  assert.deepEqual(next.events, [a, b, { ...c, playerId: '3' }])
  assert.deepEqual(board.events, [a, b, c])
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(next)), ids), next)
})
test('追加判定候補は空白・既存の黒白・重複を拒否し、確定時のみ更新する', () => {
  const role = createDefinition('seer')
  assert.equal(addJudgmentCandidate(role, '狐'), null)
  role.judgment.mode = 'extended'
  assert.equal(addJudgmentCandidate(role, '  '), null)
  assert.equal(addJudgmentCandidate(role, '黒'), null)
  assert.equal(addJudgmentCandidate(role, ' 白 '), null)
  assert.equal(addJudgmentCandidate(role, '未入力'), null)
  const next = addJudgmentCandidate(role, ' 狐 ')
  assert.equal(next.judgment.candidates[0].label, '狐')
  assert.ok(next.judgment.candidates[0].id)
  assert.equal(role.judgment.candidates.length, 0)
  assert.equal(addJudgmentCandidate(next, '狐'), null)
  assert.equal(addJudgmentCandidate(createDefinition('guard'), '狐'), null)
})
test('自分の役職は初回コピー・独立選択・旧v3互換を保ち、配信とプリセットに漏れない', () => {
  const board = copyStandardBoard([], { seer: [], medium: [], guard: [] }, [], [], 0, '人狼')
  assert.equal(board.selfRole, '人狼')
  board.roleDefinitions.push(createDefinition('partner', '共有者'), createDefinition('claim', '共有者'))
  assert.equal(multiSelfRoleOptions(board).filter(name => name === '共有者').length, 1)
  assert.ok(multiSelfRoleOptions(board).includes('村人'))
  board.selfRole = '秘密の第三陣営'
  assert.ok(multiSelfRoleOptions(board).includes('秘密の第三陣営'))
  assert.equal(validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids).selfRole, '秘密の第三陣営')
  const legacy = JSON.parse(JSON.stringify(board))
  delete legacy.selfRole
  assert.equal(validateMultiRoleBoard(legacy, ids).selfRole, '村人')
  assert.equal(validateMultiRoleBoard(legacy, ids, '騎士').selfRole, '騎士')
  assert.throws(() => validateMultiRoleBoard({...legacy, selfRole: ''}, ids))
  assert.throws(() => validateMultiRoleBoard({...legacy, selfRole: 1}, ids))
  assert.equal(JSON.stringify(projectMultiStream(board, players, '', true)).includes('秘密の第三陣営'), false)
  assert.equal(JSON.stringify(presetRoles(board.roleDefinitions)).includes('秘密の第三陣営'), false)
  assert.equal(safeSelfRoleFileName('妖狐/狂人:×'), '妖狐＿狂人＿×')
  assert.equal(Array.from(safeSelfRoleFileName('狐'.repeat(200))).length, 80)
})
test('多役職の日自動追加は明示なし・特殊イベントで翌日を開き、既存ログを削除しない', () => {
  let board = copyStandardBoard([
    { executedId: '', bittenId: '', executedNone: true },
    { executedId: '', bittenId: '', bittenNone: true },
  ], { seer: [], medium: [], guard: [] }, [], [], 0)
  assert.equal(board.dayCount, 3)
  assert.deepEqual(board.noEvents[1], ['execution'])
  assert.deepEqual(board.noEvents[2], ['death'])
  assert.equal(board.events.length, 0)
  assert.equal(board.votesByDay.length, 3)
  assert.equal(board.runoffByDay.length, 3)
  board.votesByDay[2] = {'1': '2'}
  board = normalizeMultiRoleDays(setQuickLifeEvent(board, 3, 'execution', null, '1'))
  assert.equal(board.dayCount, 4)
  assert.equal(board.votesByDay.length, 4)
  assert.deepEqual(board.votesByDay[2], {'1': '2'})
  board = normalizeMultiRoleDays(setQuickLifeEvent(board, 3, 'death', null, '2'))
  assert.equal(board.dayCount, 4)
  assert.equal(normalizeMultiRoleDays(board), board)
  board = normalizeMultiRoleDays(addLifeEvent(board, event('rev', '1', 4, 'beforeVote', 'revival')))
  assert.equal(board.dayCount, 5)
  assert.equal(board.runoffByDay.length, 5)
  board = normalizeMultiRoleDays({...board, events: board.events.filter(e=>e.id!=='rev')})
  assert.equal(board.dayCount, 5)
  assert.deepEqual(board.votesByDay[2], {'1':'2'})
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids), board)
})

test('多役職配信は夜死亡が入力済みなら同日の未入力吊りを明示する', () => {
  const board = blank()
  board.events = [event('death', '1', 1, 'afterAbility', 'death')]
  const view = projectMultiStream(board, players, '', false)
  assert.equal(streamHistory(view.days, 'execution'), '未入力')
  assert.equal(streamHistory(view.days, 'death'), '1.参加者')
})

test('霊媒の未編集欄は前日の有効な複数処刑を自動表示し、訂正は入力済み対象に上書きしない', () => {
  let board = blank()
  const medium = board.roleDefinitions.find(role => role.kind === 'medium')
  const claim = createClaim(medium, '8')
  assert.deepEqual(findingsForDay(claim, 1, board.events), [{ targetId: '', judgment: null }])
  board = setQuickLifeEvent(board, 1, 'execution', null, '2')
  board = setQuickLifeEvent(board, 1, 'execution', null, '3')
  board = setQuickLifeEvent(board, 1, 'death', null, '4')
  assert.deepEqual(findingsForDay(claim, 2, board.events), [
    { targetId: '2', judgment: null }, { targetId: '3', judgment: null },
  ])
  const edited = { ...claim, findings: { 2: [{ targetId: '2', judgment: { kind: 'black' } }] } }
  const correction = setQuickLifeEvent(board, 1, 'execution', board.events[0].id, '5')
  assert.deepEqual(findingsForDay(claim, 2, correction.events).map(item=>item.targetId), ['5','3'])
  assert.deepEqual(findingsForDay(edited, 2, correction.events), edited.findings[2])
  assert.deepEqual(findingsForDay(claim, 3, correction.events), [{ targetId: '', judgment: null }])
  assert.deepEqual(findingsForDay({ ...claim, findings: { 2: { targetId: '', judgment: null } } }, 2, correction.events).map(item=>item.targetId), ['5','3'])
})

test('旧単一結果と新複数結果を同じv3で復元し、追加行の対象参照と判定候補を検証する', () => {
  const board = blank()
  const seer = board.roleDefinitions[0]
  const medium = board.roleDefinitions[1]
  const old = { targetId: '2', judgment: { kind: 'white' } }
  const extra = { targetId: '3', judgment: { kind: 'black' } }
  board.claims = [
    { ...createClaim(seer, '1'), findings: { 1: old, 2: [old, extra, { targetId: '', judgment: null }] } },
    { ...createClaim(medium, '5'), findings: { 2: [extra, old] } },
  ]
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(board)), ids), board)
  assert.deepEqual(findingArray(board.claims[0].findings[1]), [old])
  assert.equal(referencesPlayer(board, '3'), true)
  const broken = JSON.parse(JSON.stringify(board))
  broken.claims[0].findings[2][1].targetId = 'missing'
  assert.throws(() => validateMultiRoleBoard(broken, ids))
  broken.claims[0].findings[2][1] = { targetId: '3', judgment: { kind: 'candidate', id: 'unknown' } }
  assert.throws(() => validateMultiRoleBoard(broken, ids))
})

test('配信判定は同じ日を読点でまとめ、日付や空白を付けず日順に並べる', () => {
  const board = blank()
  board.dayCount = 3
  const seer = board.roleDefinitions[0]
  const medium = board.roleDefinitions[1]
  board.claims = [
    { ...createClaim(seer, '1'), findings: {
      3: { targetId: '5', judgment: { kind: 'white' } },
      1: [{ targetId: '2', judgment: { kind: 'white' } }, { targetId: '3', judgment: { kind: 'black' } }],
      2: [{ targetId: '', judgment: null }],
    } },
    { ...createClaim(medium, '6'), findings: {
      2: [{ targetId: '3', judgment: { kind: 'black' } }, { targetId: '4', judgment: { kind: 'white' } }],
    } },
  ]
  const data = projectMultiStream(board, players, '', false)
  const seerDetails = data.roles[0].actors[0].details
  assert.deepEqual(seerDetails.map(item => item.day), [1, 3])
  assert.equal(seerDetails.map(item => item.text).join(' → '), '2.参加者○、3.参加者● → 5.参加者○')
  assert.equal(data.roles[1].actors[0].details[0].text,'3.参加者●、4.参加者○')
})


test('共有者は対等な参加者順のグループとして配信し、互いの同じ主張だけをまとめ、矛盾は保持する', () => {
  const board = blank()
  const shared = createDefinition('partner')
  board.roleDefinitions = [shared]
  board.claims = [
    { ...createClaim(shared, '8'), partners: ['4'] },
    { ...createClaim(shared, '4'), partners: ['8'] },
    { ...createClaim(shared, '5'), partners: ['8'] },
    { ...createClaim(shared, '6'), partners: ['7'], withdrawn: true },
    createClaim(shared, '9'),
  ]
  const data = projectMultiStream(board, players, '', false)
  assert.deepEqual(data.roles[0].actors.map(actor => actor.details[0]?.text ?? actor.name), [
    '4.参加者・8.参加者', '5.参加者・8.参加者', '9.参加者',
  ])
  assert.deepEqual(board.claims[0].partners, ['4'])
  assert.deepEqual(board.claims[1].partners, ['8'])
  assert.equal(board.claims[3].withdrawn, true)
})

test('未記録COの×完全削除で役職の参照がなくなり削除可能、入力済みCOは撤回して保護', () => {
  const board = blank()
  const seer = board.roleDefinitions[0]
  const custom = createDefinition('claim', '追加役職')
  board.roleDefinitions.push(custom)
  const empty = createClaim(custom, '1')
  board.claims.push(empty)
  assert.equal(removeRoleDefinition(board, custom.id), board)
  const deleted = removeMultiClaim(board, empty.id)
  assert.equal(deleted.claims.length, 0)
  assert.ok(!removeRoleDefinition(deleted, custom.id).roleDefinitions.some(role=>role.id===custom.id))
  assert.deepEqual(board.claims, [empty])
  const recorded = { ...createClaim(seer, '2'), findings: { 1: [{ targetId: '3', judgment: { kind: 'black' } }] } }
  const former = { ...createClaim(seer, '4'), withdrawn: true }
  const active = { ...createClaim(seer, '5') }
  board.claims = [recorded, former, active]
  assert.equal(claimHasDetails(recorded), true)
  assert.equal(claimHasDetails(former), false)
  const withdrawn = removeMultiClaim(board, recorded.id)
  assert.equal(withdrawn.claims[0].withdrawn, true)
  assert.deepEqual(withdrawn.claims[0].findings, recorded.findings)
  assert.equal(removeRoleDefinition(withdrawn, seer.id), withdrawn)
  const cleaned = discardEmptyWithdrawnClaims(withdrawn, seer.id)
  assert.deepEqual(cleaned.claims.map(c=>c.id), [recorded.id, active.id])
  assert.equal(removeRoleDefinition(cleaned, seer.id), cleaned)
  assert.deepEqual(validateMultiRoleBoard(JSON.parse(JSON.stringify(cleaned)), ids), cleaned)
})
