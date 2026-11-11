(() => {
  "use strict";

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);

  const button = (label, action, options = {}) => {
    const classes = ["button", options.kind ? `button-${options.kind}` : "button-secondary", options.className || ""].filter(Boolean).join(" ");
    const disabled = options.disabled ? " disabled" : "";
    const title = options.title ? ` title="${esc(options.title)}"` : "";
    const extra = Object.entries(options.data || {}).map(([key, value]) => ` data-${esc(String(key).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))}="${esc(value)}"`).join("");
    return `<button class="${classes}" type="button" data-action="${esc(action)}"${extra}${title}${disabled}>${label}</button>`;
  };

  const badge = (label, tone = "neutral", extraClass = "") =>
    `<span class="badge badge-${esc(tone)} ${esc(extraClass)}">${esc(label)}</span>`;

  const statusForRoute = (route) => ({
    needs_info: ["需要补充信息", "warning"],
    ready_for_coding: ["建议进入开发评估", "success"],
    duplicate_review: ["需人工核对重复", "warning"],
    docs_help: ["优先查看文档", "neutral"],
    decline: ["不建议受理", "danger"],
  }[route] || [route || "未返回判断", "neutral"]);

  const emptyState = (assetPage, assetSlot, heading, copy, action = "") => `
    <div class="empty-state">
      <img class="empty-art" data-asset-page="${esc(assetPage)}" data-asset-slot="${esc(assetSlot)}" alt="" aria-hidden="true">
      <h3>${esc(heading)}</h3><p>${esc(copy)}</p>${action}
    </div>`;

  const evidenceRows = (items, favorites = [], selectedId = "") => items.map((item) => {
    const active = item.id === selectedId;
    const favoriteId = item.favoriteId || `demo:evidence:${item.id}`;
    const saved = favorites.includes(favoriteId);
    return `<article class="evidence-row${active ? " is-current" : ""}" data-evidence-row="${esc(item.id)}">
      <button class="evidence-open" type="button" data-action="select-evidence" data-evidence-id="${esc(item.id)}" aria-current="${active ? "true" : "false"}">
        <span class="evidence-id">${esc(item.id)}</span><span class="evidence-copy"><strong>${esc(item.title)}</strong><small>${esc(item.description || item.kind || "来源线索")}</small></span>
      </button>
      <button class="icon-button favorite-toggle${saved ? " is-favorite" : ""}" type="button" data-action="toggle-evidence-favorite" data-favorite-id="${esc(favoriteId)}" aria-label="${saved ? "取消收藏" : "收藏"} ${esc(item.id)}" aria-pressed="${saved}">★</button>
    </article>`;
  }).join("");

  const assetMarkup = (page, slot, className = "") =>
    `<img class="${esc(className)}" data-asset-page="${esc(page)}" data-asset-slot="${esc(slot)}" alt="" aria-hidden="true">`;

  const githubMark = (className = "") =>
    `<img class="github-mark-icon${className ? ` ${esc(className)}` : ""}" src="/assets/workbench/github-mark.png" alt="" aria-hidden="true">`;

  window.IssueGateComponents = Object.freeze({ esc, button, badge, statusForRoute, emptyState, evidenceRows, assetMarkup, githubMark });
})();
