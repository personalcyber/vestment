import { type Me, api } from "../api.ts";
import { useState } from "react";
import { Button } from "../ui/index.ts";

export type AccountSection = "profile" | "security";
export const readAccount = (): AccountSection | null => { const m = /^#\/account\/(profile|security)$/.exec(location.hash)?.[1]; return (m as AccountSection | undefined) ?? null; };
export const goAccount = (s: AccountSection) => { location.hash = `/account/${s}`; };

/** Password and deleting the account. Security (two-step verification, passkeys, tokens) is the sibling page at #/account/security. */
export function AccountPage({ me, onDeleted }: { me: Me; onDeleted: () => void }) {
  const [pw, setPw] = useState({ current: "", next: "" }); const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [del, setDel] = useState({ password: "", confirm: "" }); const [delErr, setDelErr] = useState("");
  return (
    <section className="wspage" aria-labelledby="acct-h">
      <h2 id="acct-h">Account</h2>
      <h3>Change password</h3>
      <form onSubmit={async (e) => { e.preventDefault(); setPwMsg(null); try { await api.post("/api/auth/password", pw); setPw({ current: "", next: "" }); setPwMsg({ ok: true, text: "Password changed. Other sessions were signed out." }); } catch (x) { setPwMsg({ ok: false, text: (x as Error).message }); } }}>
        <label>Current password<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
        <label>New password (10+ characters)<input type="password" autoComplete="new-password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></label>
        <Button variant="primary" type="submit">Change password</Button>
      </form>
      {pwMsg && <p className={pwMsg.ok ? "okmsg" : "error"} role="status">{pwMsg.text}</p>}
      <h3>{me.role === "owner" ? "Erase everything" : "Delete my account"}</h3>
      <p className="muted small">{me.role === "owner" ? "Permanently erases every account, theme, saved section, uploaded image, Ghost connection, API token and the AI settings from this server. Your Ghost sites are not touched. This cannot be undone. To remove only your own account, make someone else an owner first and delete yours under Admin." : "Removes your account, sessions, passkeys and API tokens. Themes you created stay. Your history stays in the audit log."}</p>
      <form onSubmit={async (e) => { e.preventDefault(); setDelErr(""); try { await api.post(me.role === "owner" ? "/api/account/erase" : "/api/account/delete", del); onDeleted(); } catch (x) { setDelErr((x as Error).message); } }}>
        <label>Password<input type="password" autoComplete="current-password" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} required /></label>
        <label>Type DELETE to confirm<input value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} autoComplete="off" required /></label>
        <Button variant="danger" type="submit" disabled={del.confirm !== "DELETE" || !del.password}>{me.role === "owner" ? "Erase my account and all data" : "Delete my account"}</Button>
      </form>
      {delErr && <p className="error" role="status">{delErr}</p>}
    </section>
  );
}
