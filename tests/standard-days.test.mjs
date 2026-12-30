import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDayRecord, daySelectValue, hasLifeEntry, normalizeImportedDays,
  normalizeVisibleDays, setDayEntry, pruneDaysByValidIds,
} from '../src/standardDays.ts'
import { buildOrderedDaySummaries, buildStandardLifeHistory } from '../src/streaming.ts'

test('ア式は空欄と明示なしを区別し、最終日の入力でだけ翌日を追加する', () => {
  const blank = createDayRecord()
  const initial = normalizeVisibleDays([])
  assert.equal(initial.length, 2)
  assert.equal(daySelectValue(blank, 'executedId'), '')
  const none = setDayEntry(blank, 'executedId', 'none')
  assert.equal(daySelectValue(none, 'executedId'), 'none')
  assert.equal(none.executedId, '')
  assert.equal(hasLifeEntry(none), true)
  assert.equal(normalizeVisibleDays([none, blank]).length, 2)
  const third = normalizeVisibleDays([blank, none])
  assert.equal(third.length, 3)
  assert.equal(normalizeVisibleDays(third), third)
  assert.equal(normalizeVisibleDays([blank, setDayEntry(none, 'bittenId', 'player:1'), blank]).length, 3)
  const corrected = setDayEntry(none, 'executedId', '')
  assert.equal(hasLifeEntry(corrected), false)
  assert.equal(normalizeVisibleDays([blank, corrected, blank]).length, 3)
  const namedNone = setDayEntry(none, 'executedId', 'player:none')
  assert.equal(namedNone.executedId, 'none')
  assert.equal(daySelectValue(namedNone, 'executedId'), 'player:none')
  assert.equal(namedNone.executedNone, undefined)
})

test('旧JSONの空欄は未入力、新JSONの明示なしだけ復元し、既存のID・日数を保持する', () => {
  const source = [{ executedId: '1', bittenId: '' }, { executedId: '', bittenId: '', bittenNone: true }, {}, {}]
  const loaded = normalizeImportedDays(JSON.parse(JSON.stringify(source)))
  assert.equal(loaded.length, 4)
  assert.equal(loaded[0].executedId, '1')
  assert.equal(daySelectValue(loaded[0], 'bittenId'), '')
  assert.equal(daySelectValue(loaded[1], 'bittenId'), 'none')
  assert.equal(daySelectValue(loaded[2], 'executedId'), '')
  const pruned = pruneDaysByValidIds(loaded, new Set(['1']))
  assert.deepEqual(pruned, loaded)
  const inconsistent = normalizeImportedDays([{ executedId: '1', executedNone: true, bittenId: '' }])
  assert.equal(inconsistent[0].executedNone, undefined)
  assert.equal(inconsistent[0].executedId, '1')
})

test('配信は明示なし・進行済み未入力を区別し、未来の空欄は省略する。旧payloadも互換', () => {
  const summaries = [
    { dayNumber: 1, executedName: '', bittenName: '', bittenNone: true, roleResults: [] },
    { dayNumber: 2, executedName: 'A', bittenName: '', roleResults: [] },
  ]
  const ordered = buildOrderedDaySummaries({ latestDayNumber: 3, daySummaries: summaries })
  assert.equal(buildStandardLifeHistory(ordered, 'execution', true), '未入力 > A')
  assert.equal(buildStandardLifeHistory(ordered, 'death', true), 'なし')
  const later = { dayNumber: 3, executedName: '', executedNone: true, bittenName: 'B', roleResults: [] }
  const progressed = [...ordered.slice(0, 2), later]
  assert.equal(buildStandardLifeHistory(progressed, 'execution', true), '未入力 > A > なし')
  assert.equal(buildStandardLifeHistory(progressed, 'death', true), 'なし > 未入力 > B')
  const legacy = [{ dayNumber: 1, executedName: '', bittenName: 'B', roleResults: [] }]
  assert.equal(buildStandardLifeHistory(legacy, 'execution'), 'なし')
  assert.equal(buildStandardLifeHistory([undefined, undefined], 'death', true), '')
})