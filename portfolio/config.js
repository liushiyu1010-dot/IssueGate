// IssueGate Portfolio config — no secrets here.
// Live Analysis backend base URL. Override before app.js loads if needed.
window.ISSUEGATE_API_BASE_URL = window.ISSUEGATE_API_BASE_URL || (window.location.port === "4173" ? "http://127.0.0.1:8000" : window.location.origin);
// Optional public repo URL for the GitHub buttons (placeholder by default).
window.ISSUEGATE_REPO_URL = window.ISSUEGATE_REPO_URL || "";
