export const API = import.meta?.env?.VITE_API_URL || "/api";

export const db = {
  async saveProfile(userId, payload) {
    const res = await fetch(`${API}/profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    if (res.status === 401) return { ok: false, auth: false };
    if (!res.ok) throw new Error("saveProfile failed");
    return await res.json();
  },
  async loadProfile(userId) {
    const res = await fetch(`${API}/profile`, { credentials: "include" });
    if (!res.ok) return { ok: false, data: null };
    return await res.json();
  },
};
