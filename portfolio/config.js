// IssueGate Portfolio config — no secrets here.
// Live Analysis backend base URL. Override before app.js loads if needed.
window.ISSUEGATE_API_BASE_URL = window.ISSUEGATE_API_BASE_URL || (window.location.port === "4173" ? "http://127.0.0.1:8000" : window.location.origin);
// Optional public repo URL for the GitHub buttons (placeholder by default).
window.ISSUEGATE_REPO_URL = window.ISSUEGATE_REPO_URL || "";

// Pricing page presentation data. Model ids match the ids exposed by issuegate/models.py.
window.ISSUEGATE_PRICING = window.ISSUEGATE_PRICING || {
  currency: "CNY",
  unit: "1M Tokens",
  sourceLabel: "DeepSeek 官方价格",
  sourceUrl: "https://api-docs.deepseek.com/zh-cn/quick_start/pricing",
  priceCheckedAt: "2026-10-06",
  timezone: "Asia/Shanghai",
  peakSchedule: {
    weekdays: [1, 2, 3, 4, 5],
    intervals: [["09:00", "12:00"], ["14:00", "18:00"]],
    excludesChinesePublicHolidays: true,
    calendarYears: [2026],
    holidayDates: [
      "2026-01-01", "2026-01-02", "2026-01-03",
      "2026-02-15", "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20", "2026-02-21", "2026-02-22", "2026-02-23",
      "2026-04-04", "2026-04-05", "2026-04-06",
      "2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04", "2026-05-05",
      "2026-06-19", "2026-06-20", "2026-06-21",
      "2026-09-25", "2026-09-26", "2026-09-27",
      "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07",
    ],
    additionalWorkDates: ["2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10"],
    holidayCalendarSource: "https://www.gov.cn/zhengce/content/202511/content_7047090.htm",
  },
  periods: {
    offpeak: { label: "空闲时段", multiplier: 1 },
    peak: { label: "高峰时段", multiplier: 2 },
  },
  models: [
    {
      id: "deepseek-flash",
      name: "DeepSeek Flash",
      apiId: "deepseek-flash",
      mark: "ϟ",
      prices: { hit: 0.02, miss: 1.0, output: 4.0 },
    },
    {
      id: "deepseek-v4-pro",
      name: "DeepSeek V4 Pro",
      apiId: "deepseek-v4-pro",
      mark: "◇",
      prices: { hit: 0.15, miss: 4.5, output: 13.5 },
    },
  ],
  presets: {
    empty: { hit: 0, miss: 10000, output: 2000 },
    hit: { hit: 8000, miss: 2000, output: 2000 },
    long: { hit: 64000, miss: 16000, output: 4000 },
  },
};
