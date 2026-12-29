import test from 'node:test'
import assert from 'node:assert/strict'
import { projectStreamGrayscale, projectRoleGrayscale, groupStreamGrayscale, grayscaleColors, applyAutomaticGrayscaleScores, assignSelfParticipant } from '../src/grayscale.ts'

const players = Array.from({ length: 13 }, (_, i) => ({
  id: String(i + 1),
  name: `${i + 1}.参加者`,
  score: 5,
  note: '非公開メモ',
}))

test('全員5は空区画なしの1グループ、番号順', () => {
  const shuffled = [...players].reverse()
  const groups = groupStreamGrayscale(shuffled)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].score, 5)
  assert.deepEqual(groups[0].participants.map(p => p.id), players.map(p => p.id))
  assert.equal(shuffled[0].id, '13')
})

test('評価が分かれると必要な区画だけ昇順、同点は番号順', () => {
  const scored = players.map((p, i) => ({ ...p, score: [3, 6, 2, 5, 8, 5, 3, 9, 6, 5, 2, 8, 5][i] }))
  const groups = groupStreamGrayscale(scored)
  assert.deepEqual(groups.map(g => g.score), [2, 3, 5, 6, 8, 9])
  assert.deepEqual(groups.map(g => g.participants.length), [2, 2, 4, 2, 2, 1])
  assert.deepEqual(groups[0].participants.map(p => p.id), ['3', '11'])
  assert.deepEqual(groups[2].participants.map(p => p.id), ['4', '6', '10', '13'])
})

test('配信公開はオプトイン、死亡者除外、個人メモを送信しない', () => {
  assert.equal(projectStreamGrayscale(players, new Set(), false), undefined)
  const projected = projectStreamGrayscale(players, new Set(['1', '13']), true)
  assert.equal(projected.length, 11)
  assert.deepEqual(projected[0], { id: '2', name: '2.参加者', score: 5 })
  assert.equal('note' in projected[0], false)
  assert.deepEqual(projectStreamGrayscale([], new Set(), true), [])
})

test('全角の番号とドットに対応、番号がない場合は元の登録順', () => {
  const source = [
    { id: 'a', name: 'あおい', score: 5 },
    { id: 'b', name: '１０．おもち', score: 5 },
    { id: 'c', name: '1.カナタ', score: 5 },
    { id: 'd', name: 'しろくま', score: 5 },
  ]
  assert.deepEqual(groupStreamGrayscale(source)[0].participants.map(p => p.id), ['c', 'b', 'a', 'd'])
})

test('0と10、無効値、空配列', () => {
  const groups = groupStreamGrayscale([
    ...[0, 10, -1, 11, 1.5, NaN].map((score, i) => ({ id: String(i), name: 'A', score })),
  ])
  assert.deepEqual(groups.map(g => g.score), [0, 10])
  assert.deepEqual(groupStreamGrayscale([]), [])
  assert.equal(grayscaleColors(0).background, 'rgb(16, 16, 16)')
  assert.equal(grayscaleColors(10).background, 'rgb(244, 244, 244)')
})

test('exclude self and confirmed roles independently, restore on uncheck, and do not expose flags', () => {
  const source = players.map(p => ({ ...p, isSelf: p.id === '1', isConfirmedRole: ['2', '3'].includes(p.id) }))
  source[2].isSelf = true
  const dead = new Set(['4'])
  const projected = projectStreamGrayscale(source, dead, true)
  assert.deepEqual(projected.map(p => p.id), players.slice(4).map(p => p.id))
  assert.deepEqual(Object.keys(projected[0]).sort(), ['id', 'name', 'score'])
  source[0].isSelf = false
  source[1].isConfirmedRole = false
  source[2].isSelf = false
  assert.deepEqual(projectStreamGrayscale(source, dead, true).map(p => p.id), ['1', '2', ...players.slice(4).map(p => p.id)])
  assert.deepEqual(projectStreamGrayscale([{ ...players[0], isSelf: true }], new Set(), true), [])
})

test('CO actors and both result colors from self/confirmed seers are excluded', () => {
  const roster = players.map(p => ({...p, isConfirmedRole: ['1','4'].includes(p.id)}))
  const white = targetId => ({targetId, result:'白'})
  const black = targetId => ({targetId, result:'黒'})
  const roles = {
    seer: [
      { playerId:'1', results:[white('6'), black('7'), white('8'), white('missing')] },
      { playerId:'2', results:[white('9')] },
      { playerId:'missing', results:[white('10')] },
    ],
    medium:[{playerId:'3', results:[white('11')]}],
    guard:[{playerId:'4', results:[white('12')]}],
  }
  const ids = () => projectStreamGrayscale(roster, new Set(['13']), true, roles).map(p=>p.id)
  assert.deepEqual(ids(), ['5','9','10','11','12'])
  roster[0].isConfirmedRole = false
  assert.deepEqual(ids(), ['5','6','7','8','9','10','11','12'])
  roster[0].isConfirmedRole = true
  roles.seer[0].results[0] = black('6')
  assert.deepEqual(ids(), ['5','9','10','11','12'])
  roster[0].isSelf = true
  roster[0].isConfirmedRole = false
  assert.deepEqual(ids(), ['5','9','10','11','12'])
  roles.seer[0].playerId = ''
  assert.deepEqual(ids(), ['5','6','7','8','9','10','11','12'])
  assert.equal(projectStreamGrayscale(roster,new Set(),false,roles),undefined)
})
test('role swatches retain participant identity and entered score, without sending notes or flags', () => {
  const roster = players.map((p,i) => ({...p,score:i===0?0:i===1?10:5,isConfirmedRole:i===0}))
  const tracks = ['1','2','1','missing',''].map(playerId=>({playerId,results:[]}))
  assert.deepEqual(projectRoleGrayscale(roster,tracks),[
    {id:'1',name:roster[0].name,score:0},
    {id:'2',name:roster[1].name,score:10},
  ])
})

test('self and confirmed score ten; opposing claims and black result on self score zero; unrelated scores preserved', () => {
  const roster = players.map(p => ({...p, score: 6, isSelf:p.id==='1', isConfirmedRole:p.id==='6'}))
  const roles = {
    seer:[{playerId:'2',results:[{targetId:'1',result:'黒'}]}, {playerId:'3',results:[{targetId:'1',result:'白'}]}],
    medium:[{playerId:'1',results:[]},{playerId:'4',results:[]}],
    guard:[{playerId:'5',results:[]}],
  }
  const applied = applyAutomaticGrayscaleScores(roster, roles)
  assert.deepEqual(applied.slice(0,6).map(p=>p.score),[10,0,6,0,6,10])
  assert.equal(roster[0].score,6)
  assert.equal(applyAutomaticGrayscaleScores(applied,roles),applied)
  roles.guard.push({playerId:'1',results:[]})
  const updated = applyAutomaticGrayscaleScores(applied,roles)
  assert.equal(updated[4].score,0)
  roles.seer[1].results[0].result='黒'
  assert.equal(applyAutomaticGrayscaleScores(updated,roles)[2].score,0)
  roles.seer[0].results[0].result='白'
  const corrected = applyAutomaticGrayscaleScores(updated,roles)
  assert.equal(corrected[1].score,6) // last automatic reason gone: restore the manual score
  assert.equal(applyAutomaticGrayscaleScores(corrected.map(p=>p.id==='2'?{...p,score:7}:p),roles)[1].score,7)
})

test('confirmed or self seer black targets score zero, white keeps manual value, tentative confirmed CO rivals unaffected', () => {
  const roster = players.map(p => ({...p, score:7, isConfirmedRole:p.id==='1'}))
  const roles = {
    seer:[
      {playerId:'1',results:[{targetId:'2', result:'黒'},{targetId:'3', result:'白'}]},
      {playerId:'4',results:[{targetId:'1', result:'黒'},{targetId:'5', result:'黒'}]},
    ],
    medium:[{playerId:'2',results:[]}],guard:[],
  }
  let applied = applyAutomaticGrayscaleScores(roster,roles)
  assert.deepEqual(applied.slice(0,5).map(p=>p.score),[10,0,7,7,7])
  assert.equal(applied[1].manualScore,7)
  applied = applyAutomaticGrayscaleScores(applied.map(p=>({...p,isConfirmedRole:false})),roles)
  assert.deepEqual(applied.slice(0,5).map(p=>p.score),[7,7,7,7,7])
  applied = applyAutomaticGrayscaleScores(assignSelfParticipant(applied,'1'),roles)
  assert.deepEqual(applied.slice(0,5).map(p=>p.score),[10,0,7,0,7])
  // Switching self restores former automatic scores and applies new ones.
  applied = applyAutomaticGrayscaleScores(assignSelfParticipant(applied,'6'),roles)
  assert.deepEqual(applied.slice(0,6).map(p=>p.score),[7,7,7,7,7,10])
  assert.deepEqual(applied.filter(p=>p.isSelf).map(p=>p.id),['6'])
})
test('overlapping automatic reasons retain original manual value across JSON and restore only when all reasons end', () => {
  const roster = players.map(p=>({...p,score:4,isSelf:p.id==='1'}))
  const roles = {
    seer:[{playerId:'2',results:[{targetId:'1',result:'黒'}]}],
    medium:[{playerId:'1',results:[]},{playerId:'2',results:[]}],
    guard:[],
  }
  let applied = applyAutomaticGrayscaleScores(roster,roles)
  assert.equal(applied[1].score,0)
  assert.equal(applied[1].manualScore,4)
  applied=JSON.parse(JSON.stringify(applied))
  roles.seer[0].results[0].result='白'
  applied=applyAutomaticGrayscaleScores(applied,roles)
  assert.equal(applied[1].score,0)
  assert.equal(applied[1].manualScore,4)
  roles.medium[1].playerId=''
  applied=applyAutomaticGrayscaleScores(applied,roles)
  assert.equal(applied[1].score,4)
  assert.equal(applied[1].manualScore,undefined)
  assert.equal('manualScore' in projectRoleGrayscale(applyAutomaticGrayscaleScores(roster,roles),roles.seer)[0],false)
})
