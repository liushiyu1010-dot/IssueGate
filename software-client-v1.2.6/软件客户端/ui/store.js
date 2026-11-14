(() => {
  "use strict";

  const STORAGE_KEY = "issuegate.desktop.state.v1";
  const defaults = () => ({
    version: 1,
    activeId: "demo:pandas:50296",
    selectedIds: [],
    favorites: [],
    favoriteGroups: {},
    favoriteGroup: "all",
    groups: [],
    notes: {},
    importedSnapshots: [],
    replyDrafts: {},
    pinned: false,
    preferences: { density: "comfortable", selectedModel: "", rememberWindowPosition: true, startupAssistant: false },
    task: { id: null, status: "idle", issueUrl: "", route: "", summary: "" },
  });

  const safeParse = (value) => {
    try { return value ? JSON.parse(value) : null; } catch { return null; }
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const uniqueStrings = (value) => Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === "string" && item.length <= 300))] : [];

  function normalize(raw) {
    const base = defaults();
    if (!raw || typeof raw !== "object") return base;
    base.activeId = typeof raw.activeId === "string" ? raw.activeId : base.activeId;
    base.selectedIds = uniqueStrings(raw.selectedIds);
    base.favorites = uniqueStrings(raw.favorites);
    base.favoriteGroups = raw.favoriteGroups && typeof raw.favoriteGroups === "object" ? { ...base.favoriteGroups, ...raw.favoriteGroups } : base.favoriteGroups;
    base.groups = Array.isArray(raw.groups) ? raw.groups.filter((group) => group && typeof group.id === "string" && typeof group.name === "string").slice(0, 30) : base.groups;
    base.favoriteGroup = typeof raw.favoriteGroup === "string" && (raw.favoriteGroup === "all" || base.groups.some((group) => group.id === raw.favoriteGroup)) ? raw.favoriteGroup : "all";
    base.notes = raw.notes && typeof raw.notes === "object" && !Array.isArray(raw.notes) ? Object.fromEntries(Object.entries(raw.notes).filter(([, note]) => typeof note === "string").map(([id, note]) => [id, note.slice(0, 5000)])) : {};
    base.importedSnapshots = Array.isArray(raw.importedSnapshots) ? raw.importedSnapshots.filter((item) => item && typeof item.localId === "string" && item.snapshot && typeof item.snapshot === "object").slice(-10) : [];
    base.replyDrafts = raw.replyDrafts && typeof raw.replyDrafts === "object" && !Array.isArray(raw.replyDrafts) ? Object.fromEntries(Object.entries(raw.replyDrafts).filter(([, value]) => typeof value === "string").map(([id, value]) => [id, value.slice(0, 12000)])) : {};
    base.pinned = raw.pinned === true;
    if (raw.preferences && typeof raw.preferences === "object") {
      const preferences = raw.preferences;
      base.preferences = {
        ...base.preferences,
        density: preferences.density === "compact" ? "compact" : "comfortable",
        selectedModel: typeof preferences.selectedModel === "string" ? preferences.selectedModel.slice(0, 160) : "",
        rememberWindowPosition: preferences.rememberWindowPosition !== false,
        startupAssistant: preferences.startupAssistant === true,
      };
    }
    if (raw.task && typeof raw.task === "object") base.task = { ...base.task, ...raw.task };
    return base;
  }

  function createStore(options = {}) {
    const storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const Channel = options.BroadcastChannel || (typeof BroadcastChannel !== "undefined" ? BroadcastChannel : null);
    const storageKey = options.storageKey || STORAGE_KEY;
    const sourceId = options.sourceId || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let loadError = false;
    let state;
    try { state = normalize(safeParse(storage?.getItem(storageKey))); }
    catch { loadError = true; state = defaults(); }
    let revision = 0;
    const listeners = new Set();
    const actionListeners = new Set();
    const channel = Channel ? new Channel(options.channelName || "issuegate.desktop.sync.v1") : null;

    const emit = () => {
      const copy = clone(state);
      for (const listener of listeners) listener(copy);
    };
    const persist = (broadcast = true) => {
      revision += 1;
      let persisted = true;
      try { storage?.setItem(storageKey, JSON.stringify(state)); } catch { persisted = false; /* private browsing or full storage; in-memory state remains available */ }
      if (broadcast) {
        try { channel?.postMessage({ sourceId, revision, state }); } catch { /* a closed channel does not affect local state */ }
      }
      emit();
      return persisted;
    };
    if (channel) {
      channel.onmessage = (event) => {
        const message = event?.data;
        if (!message || message.sourceId === sourceId) return;
        if (message.action === "focus-detail" && typeof message.id === "string" && message.id.length <= 300) {
          for (const listener of actionListeners) listener({ action: "focus-detail", id: message.id });
          return;
        }
        if (!message.state || typeof message.state !== "object") return;
        state = normalize(message.state);
        revision = Math.max(revision, Number(message.revision) || 0);
        try { storage?.setItem(storageKey, JSON.stringify(state)); } catch { /* keep received state in memory */ }
        emit();
      };
    }

    return Object.freeze({
      getState: () => clone(state),
      getLoadError: () => loadError,
      reload() {
        try { state = normalize(safeParse(storage?.getItem(storageKey))); loadError = false; emit(); return true; }
        catch { loadError = true; emit(); return false; }
      },
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      subscribeActions(listener) { actionListeners.add(listener); return () => actionListeners.delete(listener); },
      requestFocusDetail(id) {
        if (typeof id === "string" && id.length <= 300) {
          try { channel?.postMessage({ sourceId, action: "focus-detail", id }); } catch { /* a closed peer does not affect local state */ }
        }
      },
      setActiveId(id) { state.activeId = typeof id === "string" ? id : null; persist(); },
      setSelectedIds(ids) { state.selectedIds = uniqueStrings(ids); persist(); },
      toggleSelected(id) {
        const selected = new Set(state.selectedIds);
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        state.selectedIds = [...selected]; persist();
      },
      setFavorite(id, enabled, group) {
        const previous = clone(state);
        const favorites = new Set(state.favorites);
        if (enabled) favorites.add(id); else favorites.delete(id);
        state.favorites = [...favorites];
        if (enabled && group && state.groups.some((item) => item.id === group)) state.favoriteGroups[id] = group;
        const saved = persist();
        if (!saved) { state = previous; emit(); }
        return saved;
      },
      setFavoriteGroup(id, group) {
        if (!state.favorites.includes(id) || typeof group !== "string" || (group && !state.groups.some((item) => item.id === group))) return false;
        const previous = clone(state);
        if (group) state.favoriteGroups[id] = group;
        else delete state.favoriteGroups[id];
        const saved = persist();
        if (!saved) { state = previous; emit(); }
        return saved;
      },
      setFavoriteGroupFilter(id) {
        const next = id === "all" || state.groups.some((item) => item.id === id) ? id : "all";
        const previous = clone(state);
        state.favoriteGroup = next;
        const saved = persist();
        if (!saved) { state = previous; emit(); }
        return saved;
      },
      addGroup(id, name) {
        const normalizedId = String(id || "").trim().slice(0, 40);
        const normalizedName = String(name || "").trim().slice(0, 40);
        const duplicateName = state.groups.some((item) => item.name.trim().toLocaleLowerCase() === normalizedName.toLocaleLowerCase());
        if (!normalizedId || !normalizedName || duplicateName || state.groups.some((item) => item.id === normalizedId) || state.groups.length >= 30) return false;
        const previous = clone(state);
        state.groups = [...state.groups, { id: normalizedId, name: normalizedName }];
        if (!persist()) { state = previous; emit(); return false; }
        return true;
      },
      renameGroup(id, name) {
        const normalizedName = String(name || "").trim().slice(0, 40);
        const group = state.groups.find((item) => item.id === id);
        const duplicateName = state.groups.some((item) => item.id !== id && item.name.trim().toLocaleLowerCase() === normalizedName.toLocaleLowerCase());
        if (!group || !normalizedName || duplicateName) return false;
        const previous = clone(state);
        state.groups = state.groups.map((item) => item.id === id ? { ...item, name: normalizedName } : item);
        if (!persist()) { state = previous; emit(); return false; }
        return true;
      },
      removeGroup(id) {
        if (!state.groups.some((item) => item.id === id)) return false;
        const previous = clone(state);
        state.groups = state.groups.filter((item) => item.id !== id);
        for (const [favoriteId, groupId] of Object.entries(state.favoriteGroups)) {
          if (groupId === id) delete state.favoriteGroups[favoriteId];
        }
        if (state.favoriteGroup === id) state.favoriteGroup = "all";
        if (!persist()) { state = previous; emit(); return false; }
        return true;
      },
      moveFavoriteGroups(ids, group) {
        const target = typeof group === "string" ? group : "";
        if (target && !state.groups.some((item) => item.id === target)) return false;
        const favorites = new Set(uniqueStrings(ids).filter((id) => state.favorites.includes(id)));
        if (!favorites.size) return true;
        const previous = clone(state);
        for (const id of favorites) {
          if (target) state.favoriteGroups[id] = target;
          else delete state.favoriteGroups[id];
        }
        if (!persist()) { state = previous; emit(); return false; }
        return true;
      },
      setNote(id, note) {
        const previous = clone(state);
        state.notes[id] = String(note ?? "").slice(0, 5000);
        const saved = persist();
        if (!saved) { state = previous; emit(); }
        return saved;
      },
      setReplyDraft(id, value) {
        const previous = clone(state);
        state.replyDrafts[id] = String(value ?? "").slice(0, 12000);
        const saved = persist();
        if (!saved) { state = previous; emit(); }
        return saved;
      },
      setPinned(value) { state.pinned = Boolean(value); persist(); },
      setPreference(key, value) {
        if (!new Set(["density", "selectedModel", "rememberWindowPosition", "startupAssistant"]).has(key)) return;
        if (key === "density" && !["comfortable", "compact"].includes(value)) return;
        if (key === "selectedModel" && typeof value !== "string") return;
        if (["rememberWindowPosition", "startupAssistant"].includes(key) && typeof value !== "boolean") return;
        state.preferences = { ...state.preferences, [key]: value };
        persist();
      },
      setTask(task) { state.task = { ...state.task, ...(task && typeof task === "object" ? task : {}) }; persist(); },
      addImportedSnapshot(localId, snapshot, filename = "imported.json") {
        const item = { localId, filename: String(filename).slice(0, 260), snapshot: clone(snapshot), importedAt: new Date().toISOString() };
        state.importedSnapshots = [...state.importedSnapshots.filter((entry) => entry.localId !== localId), item].slice(-10);
        persist(); return clone(item);
      },
      removeImportedSnapshot(localId) { state.importedSnapshots = state.importedSnapshots.filter((item) => item.localId !== localId); state.selectedIds = state.selectedIds.filter((id) => id !== localId); persist(); },
      close() { channel?.close?.(); listeners.clear(); actionListeners.clear(); },
    });
  }

  window.IssueGateStore = Object.freeze({ STORAGE_KEY, createStore });
})();
