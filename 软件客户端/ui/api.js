(() => {
  "use strict";

  function createApi(options = {}) {
    const fetchImpl = options.fetchImpl || fetch.bind(window);
    const baseUrl = String(options.baseUrl || "").replace(/\/$/, "");

    async function request(path, init = {}) {
      let response;
      try {
        response = await fetchImpl(`${baseUrl}${path}`, {
          ...init,
          headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) },
        });
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        throw new Error("无法连接本地 IssueGate 服务，请确认桌面服务仍在运行。");
      }
      const raw = await response.text();
      let payload = null;
      if (raw) {
        try { payload = JSON.parse(raw); } catch { payload = null; }
      }
      if (!response.ok) {
        const detail = payload?.detail || payload?.error || `请求失败（HTTP ${response.status}）`;
        throw new Error(String(detail));
      }
      if (payload === null) throw new Error("本地服务返回了无法读取的数据。");
      return payload;
    }

    function getAnalysisReadiness({ health, models, embedding } = {}) {
      if (health?.status !== "ok" || health.llm_enabled !== true) {
        return { ready: false, message: "IssueGate 在线分析服务暂不可用" };
      }
      if (models?.llm_enabled !== true || !Array.isArray(models.models) || models.models.length === 0) {
        return { ready: false, message: "IssueGate 在线模型当前未启用" };
      }
      if (!embedding) return { ready: false, message: "无法读取服务器 BGE-M3 语义状态" };
      if (embedding.provider !== "bge-m3") return { ready: false, message: "服务器当前未启用 BGE-M3 语义模块" };
      if (embedding.status !== "ready" || embedding.ready !== true || embedding.semantic_ready === false) {
        return { ready: false, message: "服务器 BGE-M3 语义模块尚未就绪" };
      }
      return { ready: true, message: "IssueGate 在线服务与 BGE-M3 语义模块已就绪" };
    }

    return Object.freeze({
      getAnalysisReadiness,
      getHealth: () => request("/api/desktop/remote/health"),
      getModels: ({ signal } = {}) => request("/api/desktop/remote/models", { signal }),
      getEmbeddingStatus: () => request("/api/desktop/remote/embedding-status"),
      getDiagnostics: () => request("/api/desktop/diagnostics"),
      getWindowPreferences: () => request("/api/desktop/window"),
      updateWindowPreferences: (preferences) => request("/api/desktop/window", { method: "PATCH", body: JSON.stringify(preferences) }),
      showMain: () => request("/api/desktop/window/main", { method: "POST" }),
      showAssistant: () => request("/api/desktop/window/assistant", { method: "POST" }),
      hideAssistant: () => request("/api/desktop/window/assistant/hide", { method: "POST" }),
      openDataDirectory: () => request("/api/desktop/window/open-data-directory", { method: "POST" }),
      listAnalyses: (limit = 200) => request(`/api/desktop/analyses?limit=${encodeURIComponent(limit)}`),
      getAnalysis: (id) => request(`/api/desktop/analyses/${encodeURIComponent(id)}`),
      exportAnalysis: (id) => request(`/api/desktop/analyses/${encodeURIComponent(id)}/export`),
      deleteAnalysis: (id) => request(`/api/desktop/analyses/${encodeURIComponent(id)}`, { method: "DELETE" }),
      analyze: ({ issueUrl, model, signal, idempotencyKey }) => request("/api/desktop/remote/analyze", {
        method: "POST",
        signal,
        ...(idempotencyKey ? { headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey } } : {}),
        body: JSON.stringify({ issue_url: issueUrl, ...(model ? { model } : {}) }),
      }),
    });
  }

  window.IssueGateApi = Object.freeze({ createApi });
})();
