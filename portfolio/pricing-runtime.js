(function (root) {
  'use strict';

  const isCount = value => Number.isSafeInteger(value) && value >= 0;
  const roundCost = value => Math.round((value + Number.EPSILON) * 1e10) / 1e10;

  function billingPeriod(timestamp, pricing) {
    if (typeof timestamp !== 'string' || !Number.isFinite(Date.parse(timestamp))) return null;
    const schedule = pricing.peakSchedule;
    const timezone = pricing.timezone || 'Asia/Shanghai';
    if (!schedule || !Array.isArray(schedule.weekdays) || !Array.isArray(schedule.intervals)) return 'offpeak';
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const day = ({Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6, Sun:7})[values.weekday];
    const localDate = `${values.year}-${values.month}-${values.day}`;
    const minuteOfDay = Number(values.hour) * 60 + Number(values.minute);
    const inPeakWindow = schedule.intervals.some(([start, end]) => {
      const toMinutes = time => {
        const [hour, minute] = String(time).split(':').map(Number);
        return hour * 60 + minute;
      };
      return minuteOfDay >= toMinutes(start) && minuteOfDay < toMinutes(end);
    });
    if (!inPeakWindow) return 'offpeak';
    if (schedule.excludesChinesePublicHolidays) {
      const calendarYears = schedule.calendarYears;
      if (Array.isArray(calendarYears) && !calendarYears.includes(Number(values.year))) return null;
      if (schedule.holidayDates?.includes(localDate)) return 'offpeak';
      if (schedule.additionalWorkDates?.includes(localDate)) return 'peak';
    }
    if (!schedule.weekdays.includes(day)) return 'offpeak';
    return 'peak';
  }

  function summarizeRuntimeCalls(modelCalls, pricing) {
    const source = Array.isArray(modelCalls) ? modelCalls : [];
    const models = new Map((pricing.models || []).map(model => [model.id, model]));
    let missingUsage = 0;
    let unpricedCalls = 0;
    let approximate = false;
    let knownCost = 0;
    let knownInputTokens = 0;
    let knownOutputTokens = 0;
    let knownHitTokens = 0;
    let allCacheSplitsKnown = source.length > 0;
    const calls = source.map(record => {
      const inputKnown = isCount(record?.prompt_tokens);
      const outputKnown = isCount(record?.completion_tokens);
      const modelId = record?.returned_model || record?.requested_model || null;
      const model = modelId ? models.get(modelId) : null;
      const period = billingPeriod(record?.requested_at, pricing);
      if (inputKnown) knownInputTokens += record.prompt_tokens;
      if (outputKnown) knownOutputTokens += record.completion_tokens;
      if (!inputKnown || !outputKnown) missingUsage += 1;

      const hitKnown = isCount(record?.prompt_cache_hit_tokens);
      const missKnown = isCount(record?.prompt_cache_miss_tokens);
      const cacheSplitKnown = inputKnown && hitKnown && missKnown && record.prompt_cache_hit_tokens + record.prompt_cache_miss_tokens === record.prompt_tokens;
      let hitTokens = null;
      let missTokens = null;
      if (cacheSplitKnown) {
        hitTokens = record.prompt_cache_hit_tokens;
        missTokens = record.prompt_cache_miss_tokens;
        knownHitTokens += hitTokens;
      } else {
        allCacheSplitsKnown = false;
        if (inputKnown) {
          hitTokens = 0;
          missTokens = record.prompt_tokens;
          approximate = true;
        }
      }

      const rates = model?.prices;
      const periodConfig = pricing.periods?.[period];
      let inputCost = null;
      let outputCost = null;
      let cost = null;
      const usageComplete = inputKnown && outputKnown;
      if (usageComplete && rates && periodConfig && isCount(periodConfig.multiplier)) {
        inputCost = (hitTokens * rates.hit + missTokens * rates.miss) * periodConfig.multiplier / 1000000;
        outputCost = record.completion_tokens * rates.output * periodConfig.multiplier / 1000000;
        cost = roundCost(inputCost + outputCost);
        knownCost += cost;
      } else if (usageComplete) {
        unpricedCalls += 1;
      }
      return {
        stage: record?.stage || '模型调用',
        modelId,
        modelName: model?.name || modelId || '模型未知',
        requestedAt: record?.requested_at || null,
        period,
        periodStatus: period === null ? 'calendar-unknown' : 'known',
        inputTokens: inputKnown ? record.prompt_tokens : null,
        outputTokens: outputKnown ? record.completion_tokens : null,
        reasoningTokens: isCount(record?.reasoning_tokens) ? record.reasoning_tokens : null,
        cacheHitTokens: hitTokens,
        cacheMissTokens: missTokens,
        cacheSplitKnown,
        multiplier: periodConfig?.multiplier ?? null,
        unitRates: rates && periodConfig ? {
          hit: rates.hit * periodConfig.multiplier,
          miss: rates.miss * periodConfig.multiplier,
          output: rates.output * periodConfig.multiplier,
        } : null,
        inputCost: inputCost === null ? null : roundCost(inputCost),
        outputCost: outputCost === null ? null : roundCost(outputCost),
        cost,
        status: !inputKnown || !outputKnown ? 'usage-missing' : !rates || !periodConfig ? 'rate-missing' : 'priced',
      };
    });

    const partial = missingUsage > 0 || unpricedCalls > 0;
    return {
      status: source.length === 0 ? 'unknown' : partial ? 'partial' : approximate ? 'estimated' : 'measured',
      complete: source.length > 0 && !partial,
      cacheSplitKnown: allCacheSplitsKnown,
      missingUsage,
      unpricedCalls,
      calls,
      totals: {
        inputTokens: partial ? null : knownInputTokens,
        outputTokens: partial ? null : knownOutputTokens,
        cacheHitTokens: allCacheSplitsKnown ? knownHitTokens : null,
        reasoningTokens: calls.every(call => call.reasoningTokens !== null) ? calls.reduce((sum, call) => sum + call.reasoningTokens, 0) : null,
        cost: partial ? null : roundCost(knownCost),
        knownCost: roundCost(knownCost),
      },
    };
  }

  const api = {billingPeriod, summarizeRuntimeCalls};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.IssueGateRuntimePricing = api;
})(typeof globalThis === 'undefined' ? this : globalThis);
