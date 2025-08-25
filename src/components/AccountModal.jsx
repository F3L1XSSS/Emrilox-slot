import React, { useState } from "react";
import Modal from "./Modal";

export default function AccountModal({ session, onLogin, onLogout, onClose }) {
  const [userId, setUserId] = useState(session?.userId || "");
  const [displayName, setDisplayName] = useState(session?.displayName || "");

  return (
    <Modal title="Account" onClose={onClose}>
      {session ? (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-xl">👤</span>
            <div>
              <div className="font-semibold">{session.displayName || "No name"}</div>
              <div className="text-slate-400 text-xs">{session.userId}</div>
            </div>
          </div>
          <div className="text-xs text-slate-400">
            Linked to local balances. Wire your backend in <code>db.saveProfile/loadProfile</code>.
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { onLogout(); onClose?.(); }}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700"
            >
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!userId) return;
            onLogin({ userId, displayName: displayName || userId });
            onClose?.();
          }}
        >
          <div className="grid gap-2">
            <label className="text-xs text-slate-400">User ID (e.g. email or uid)</label>
            <input
              value={userId}
              onChange={(e) => setUserId(e.target.value.trim())}
              className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 outline-none"
              placeholder="user_123 or you@mail.com"
              required
            />
          </div>
          <div className="grid gap-2">
            <label className="text-xs text-slate-400">Display name (optional)</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 outline-none"
              placeholder="Emrilox"
            />
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-semibold"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
