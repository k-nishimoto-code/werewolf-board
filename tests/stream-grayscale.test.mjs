import test from 'node:test'
import assert from 'node:assert/strict'
import { projectStreamGrayscale, groupStreamGrayscale, grayscaleColors } from '../src/grayscale.ts'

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

test('評価が分かれると必要な区画だけ降順、同点は番号順', () => {
  const scored = players.map((p, i) => ({ ...p, score: [3, 6, 2, 5, 8, 5, 3, 9, 6, 5, 2, 8, 5][i] }))
  const groups = groupStreamGrayscale(scored)
  assert.deepEqual(groups.map(g => g.score), [9, 8, 6, 5, 3, 2])
  assert.deepEqual(groups.map(g => g.participants.length), [1, 2, 2, 4, 2, 2])
  assert.deepEqual(groups[5].participants.map(p => p.id), ['3', '11'])
  assert.deepEqual(groups[3].participants.map(p => p.id), ['4', '6', '10', '13'])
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
  assert.deepEqual(groups.map(g => g.score), [10, 0])
  assert.deepEqual(groupStreamGrayscale([]), [])
  assert.equal(grayscaleColors(0).background, 'rgb(16, 16, 16)')
  assert.equal(grayscaleColors(10).background, 'rgb(244, 244, 244)')
})
