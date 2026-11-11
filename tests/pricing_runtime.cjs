const {test} = require('node:test');
const assert = require('node:assert/strict');
const {summarizeRuntimeCalls} = require('../portfolio/pricing-runtime.js');

const pricing = {
  currency: 'CNY',
  timezone: 'Asia/Shanghai',
  peakSchedule: {
    weekdays: [1, 2, 3, 4, 5], intervals: [['09:00', '12:00'], ['14:00', '18:00']],
    excludesChinesePublicHolidays: true, calendarYears: [2026],
    holidayDates: ['2026-10-01','2026-10-02','2026-10-03','2026-10-04','2026-10-05','2026-10-06','2026-10-07'],
    additionalWorkDates: ['2026-10-10'],
  },
  periods: {offpeak: {label: '空闲时段', multiplier: 1}, peak: {label: '高峰时段', multiplier: 2}},
  models: [
    {id: 'deepseek-flash', prices: {hit: 0.02, miss: 1, output: 4}},
    {id: 'deepseek-v4-pro', prices: {hit: 0.15, miss: 4.5, output: 13.5}},
  ],
};

test('sums actual multi-stage calls by model and Beijing billing period', () => {
  const result = summarizeRuntimeCalls([
    {stage: 'retrieval', returned_model: 'deepseek-flash', requested_at: '2026-10-12T01:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100, reasoning_tokens: 60, prompt_cache_hit_tokens: 400, prompt_cache_miss_tokens: 600},
    {stage: 'synthesis', returned_model: 'deepseek-v4-pro', requested_at: '2026-10-12T03:00:00+00:00', prompt_tokens: 2000, completion_tokens: 500, reasoning_tokens: 300, prompt_cache_hit_tokens: 1000, prompt_cache_miss_tokens: 1000},
  ], pricing);

  assert.equal(result.status, 'measured');
  assert.equal(result.calls.length, 2);
  assert.equal(result.totals.inputTokens, 3000);
  assert.equal(result.totals.outputTokens, 600);
  assert.equal(result.totals.cacheHitTokens, 1400);
  assert.equal(result.totals.reasoningTokens, 360);
  assert.ok(Math.abs(result.totals.cost - 0.024816) < 1e-10);
  assert.equal(result.calls[0].period, 'peak');
  assert.equal(result.calls[1].period, 'peak');
});

test('uses off-peak prices outside configured weekday windows', () => {
  const result = summarizeRuntimeCalls([
    {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2026-10-03T02:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100},
  ], pricing);
  assert.equal(result.calls[0].period, 'offpeak');
  assert.equal(result.totals.cost, 0.0014);
});

test('excludes public holidays and includes official makeup workdays', () => {
  const holiday = summarizeRuntimeCalls([
    {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2026-10-05T01:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100},
  ], pricing);
  const makeupWorkday = summarizeRuntimeCalls([
    {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2026-10-10T01:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100},
  ], pricing);
  assert.equal(holiday.calls[0].period, 'offpeak');
  assert.equal(holiday.totals.cost, 0.0014);
  assert.equal(makeupWorkday.calls[0].period, 'peak');
  assert.equal(makeupWorkday.totals.cost, 0.0028);
});

test('leaves peak-period pricing unconfirmed when the holiday calendar is not covered', () => {
  const result = summarizeRuntimeCalls([
    {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2027-10-11T01:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100},
  ], pricing);
  assert.equal(result.status, 'partial');
  assert.equal(result.calls[0].period, null);
  assert.equal(result.calls[0].cost, null);
  assert.equal(result.totals.cost, null);
});

test('uses miss rate conservatively when cache split is missing', () => {
  const result = summarizeRuntimeCalls([
    {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2026-10-04T02:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100},
  ], pricing);
  assert.equal(result.status, 'estimated');
  assert.equal(result.calls[0].cacheSplitKnown, false);
  assert.equal(result.calls[0].inputCost, 0.001);
  assert.equal(result.totals.cost, 0.0014);
});

test('marks unknown model rates and missing usage without treating them as zero', () => {
  const result = summarizeRuntimeCalls([
    {stage: 'retrieval', requested_model: 'unpriced-model', prompt_tokens: 1000, completion_tokens: 100},
    {stage: 'synthesis', requested_model: 'deepseek-flash'},
  ], pricing);
  assert.equal(result.status, 'partial');
  assert.equal(result.complete, false);
  assert.equal(result.missingUsage, 1);
  assert.equal(result.unpricedCalls, 1);
  assert.equal(result.totals.cost, null);
});

test('reasoning tokens are shown as an output detail and never double charged', () => {
  const call = {stage: 'synthesis', requested_model: 'deepseek-flash', requested_at: '2026-10-04T02:00:00+00:00', prompt_tokens: 1000, completion_tokens: 100, reasoning_tokens: 80};
  const result = summarizeRuntimeCalls([call], pricing);
  assert.equal(result.totals.outputTokens, 100);
  assert.equal(result.totals.reasoningTokens, 80);
  assert.equal(result.totals.cost, 0.0014);
});
