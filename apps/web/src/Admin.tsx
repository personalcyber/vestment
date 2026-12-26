import { useCallback, useEffect, useState } from "react";
import { Modal, confirmDialog, Tabs, Banner, Loading, Button, EmptyRow } from "./ui/index.ts";
import { api, type Me, type Site } from "./api.ts";
import { AuditView } from "./AuditView.tsx";
import { Migrate } from "./Migrate.tsx";
import { Updates } from "./Updates.tsx";

type User = { id: string; username: string; displayName: string; role: "owner" | "admin" | "user"; status: string; lastLogin: number | null; methods: { password: boolean; totp: boolean; passkeys: number }; sites: { siteId: string; role: string }[] };
type Policy = { requireMfa: "none" | "admins" | "everyone"; allowPassword: boolean; sessionIdleMinutes: number; sessionAbsoluteDays: number; lockoutThreshold: number; lockoutMinutes: number; auditRetentionDays: number };
const ROLES = ["viewer", "editor", "manager"] as const;
const when = (t: number | null) => (t ? new Date(t).toLocaleString() : "never");

export function Admin({ me }: { me: Me }) {
  const [tab, setTab] = useState<"users" | "access" | "security" | "audit" | "migrate" | "updates">("users"); const [users, setUsers] = useState<User[]>([]); const [sites, setSites] = useState<Site[]>([]); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => { setUsers(await api.get<User[]>("/api/users")); setSites(await api.get<Site[]>("/api/sites")); }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, ok?: string) => { setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, text: ok }); await load(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  return (
    <section className="wspage admin" aria-labelledby="admin-h">
      <div className="adminhead"><h2 id="admin-h">Administration</h2></div>
      <Tabs value={tab} onChange={setTab} items={(["users", "access", "security", "audit", ...(me.role === "owner" ? ["migrate" as const, "updates" as const] : [])] as const).map((t) => ({ id: t, label: { users: "Users", access: "Site access", security: "Security policy", audit: "Audit log", migrate: "Move install", updates: "Updates" }[t] }))} />
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}
      {tab === "users" && <Users me={me} users={users} sites={sites} run={run} />}
      {tab === "access" && <Access users={users} sites={sites} run={run} />}
      {tab === "security" && <PolicyForm />}
      {tab === "migrate" && me.role === "owner" && <Migrate />}
      {tab === "updates" && me.role === "owner" && <Updates />}
      {tab === "audit" && <AuditView endpoint="/api/audit" admin users={users} />}
    </section>
  );
}

type Run = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
function Users({ me, users, sites, run }: { me: Me; users: User[]; sites: Site[]; run: Run }) {
  const [inv, setInv] = useState<{ role: string; hours: string; grants: Record<string, string> } | null>(null); const [link, setLink] = useState<string | null>(null);
  const makeInvite = () => run(async () => { const r = await api.post<{ inviteUrl: string }>("/api/users/invite", { role: inv!.role, expiresHours: Number(inv!.hours) || 72, grants: Object.entries(inv!.grants).filter(([, v]) => v).map(([siteId, role]) => ({ siteId, role })) }); setLink(r.inviteUrl); setInv(null); });
  return (<>
    <div className="row"><Button variant="primary" onClick={() => setInv({ role: "user", hours: "72", grants: {} })}>Invite someone</Button></div>
    {link && <Banner tone="warn" role="alert"><b>Send this link</b><p className="small">It works once and expires. It is not shown again.</p><code className="token">{link}</code><div className="row"><Button onClick={() => void navigator.clipboard?.writeText(link)}>Copy</Button><Button onClick={() => setLink(null)}>Done</Button></div></Banner>}
    {inv && <form className="card stack" onSubmit={(e) => { e.preventDefault(); void makeInvite(); }}>
      <label>Role<select value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}><option value="user">User (only the sites you pick)</option><option value="admin">Admin (every site and user management)</option>{me.role === "owner" && <option value="owner">Owner</option>}</select></label>
      {inv.role === "user" && <fieldset><legend className="small muted">Site access</legend>{sites.map((s) => <label key={s.id} className="row">{s.name}<select value={inv.grants[s.id] ?? ""} onChange={(e) => setInv({ ...inv, grants: { ...inv.grants, [s.id]: e.target.value } })}><option value="">No access</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>)}{!sites.length && <p className="muted small">Connect a site first.</p>}</fieldset>}
      <label>Link works for (hours)<input type="number" min={1} max={720} value={inv.hours} onChange={(e) => setInv({ ...inv, hours: e.target.value })} /></label>
      <div className="row"><Button variant="primary" type="submit">Create link</Button><Button type="button" onClick={() => setInv(null)}>Cancel</Button></div></form>}
    <div className="tablewrap"><table className="gb-sub"><thead><tr><th>User</th><th>Role</th><th>Sign-in</th><th>Last sign-in</th><th /></tr></thead><tbody>
      {users.map((u) => { const self = u.id === me.userId; const locked = me.role !== "owner" && u.role === "owner"; return (
        <tr key={u.id}><td><b>{u.username}</b>{self && <span className="muted small"> (you)</span>}{u.status !== "active" && <span className="error small"> {u.status}</span>}</td>
          <td><select aria-label={`Role for ${u.username}`} value={u.role} disabled={locked} onChange={async (e) => { const role = e.target.value; if (await confirmDialog({ message: `Change ${u.username} to ${role}? They will be signed out.`, confirmLabel: "Change role" })) void run(() => api.patch(`/api/users/${u.id}`, { role }), "Role changed."); }}>
            {(me.role === "owner" ? ["owner", "admin", "user"] : ["admin", "user", ...(u.role === "owner" ? ["owner"] : [])]).map((r) => <option key={r}>{r}</option>)}</select></td>
          <td className="small">{[u.methods.password && "password", u.methods.totp && "app code", u.methods.passkeys > 0 && `${u.methods.passkeys} passkey${u.methods.passkeys > 1 ? "s" : ""}`].filter(Boolean).join(" · ") || "none"}</td><td className="small">{when(u.lastLogin)}</td>
          <td className="actcell"><div className="actflex">{!locked && <>
            <Button onClick={() => run(() => api.patch(`/api/users/${u.id}`, { status: u.status === "disabled" ? "active" : "disabled" }), u.status === "disabled" ? "Account enabled." : "Account disabled.")}>{u.status === "disabled" ? "Enable" : "Disable"}</Button>
            <Button onClick={async () => { if (await confirmDialog({ message: `Reset sign-in for ${u.username}? Their password, app code and passkeys are cleared and you get a link to send.`, confirmLabel: "Reset sign-in", danger: true })) void run(async () => setLink((await api.post<{ inviteUrl: string }>(`/api/users/${u.id}/reset`)).inviteUrl)); }}>Reset sign-in</Button>
            <Button variant="danger" onClick={async () => { if (await confirmDialog({ message: `Delete ${u.username}? Their history stays in the audit log.`, confirmLabel: "Delete", danger: true })) void run(() => api.del(`/api/users/${u.id}`), "User deleted."); }}>Delete</Button></>}</div></td></tr>); })}
    </tbody></table></div></>);
}

function Access({ users, sites, run }: { users: User[]; sites: Site[]; run: Run }) {
  const plain = users.filter((u) => u.role === "user");
  if (!sites.length) return <p className="muted">Connect a Ghost site first.</p>;
  return (<><ul className="rolelegend small" aria-label="What each role can do">
      <li><b className="rolechip" data-role="viewer">viewer</b> reads</li>
      <li><b className="rolechip" data-role="editor">editor</b> edits themes and sees form entries</li>
      <li><b className="rolechip" data-role="manager">manager</b> also deploys and changes the site</li>
    </ul><p className="muted small">Owners and admins can manage every site.</p>
    <div className="tablewrap"><table className="gb-sub accesstable"><thead><tr><th scope="col">User</th>{sites.map((s) => <th scope="col" key={s.id}>{s.name}</th>)}</tr></thead><tbody>
      {plain.map((u) => <tr key={u.id}><th scope="row" className="accessuser">{u.username}</th>{sites.map((s) => { const cur = u.sites.find((x) => x.siteId === s.id)?.role ?? "";
        return <td key={s.id}><select className="accesssel" data-role={cur || "none"} aria-label={`${u.username} on ${s.name}`} value={cur} onChange={(e) => void run(() => (e.target.value ? api.put(`/api/users/${u.id}/sites/${s.id}`, { role: e.target.value }) : api.del(`/api/users/${u.id}/sites/${s.id}`)), "Access updated. They were signed out so it applies at once.")}><option value="">None</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>; })}</tr>)}
      {!plain.length && <EmptyRow colSpan={sites.length + 1}>No plain users yet. Invite someone from the Users tab.</EmptyRow>}</tbody></table></div></>);
}

function PolicyForm() {
  const [p, setP] = useState<Policy | null>(null); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { api.get<Policy>("/api/settings/security").then(setP); }, []);
  if (!p) return <Loading />;
  const num = (k: keyof Policy, label: string, min: number, max: number, help?: string) => <label>{label}<input type="number" min={min} max={max} value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} />{help && <span className="muted small">{help}</span>}</label>;
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { setP(await api.put<Policy>("/api/settings/security", p)); setMsg({ ok: true, text: "Saved." }); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); } }}>
      <label>Require two-step verification<select value={p.requireMfa} onChange={(e) => setP({ ...p, requireMfa: e.target.value as Policy["requireMfa"] })}><option value="none">Nobody (optional)</option><option value="admins">Owners and admins</option><option value="everyone">Everyone</option></select>
        <span className="muted small">People covered must use an authenticator app or a passkey before they can do anything else. At least one owner must have one set up first.</span></label>
      <label className="check"><input type="checkbox" checked={p.allowPassword} onChange={(e) => setP({ ...p, allowPassword: e.target.checked })} /> Allow signing in with a password <span className="muted small">(turn off only when everyone has a passkey)</span></label>
      <div className="fgrid">{num("sessionIdleMinutes", "Sign out after idle (minutes)", 5, 43200)}{num("sessionAbsoluteDays", "Sign out after (days)", 1, 90)}{num("lockoutThreshold", "Lock after failed attempts", 3, 20)}{num("lockoutMinutes", "Lock for (minutes)", 1, 1440)}{num("auditRetentionDays", "Keep the audit log (days)", 0, 3650, "0 keeps everything")}</div>
      {msg && <p className={msg.ok ? "okmsg" : "error"} role="status">{msg.text}</p>}<div className="row"><Button variant="primary" type="submit">Save</Button></div>
    </form>);
}

/** Per-site view for managers: who has access, and the site's own activity. */
export function SiteAccess({ site, onClose }: { site: Site; onClose: () => void }) {
  const [members, setMembers] = useState<{ userId: string; username: string; role: string }[]>([]); const [msg, setMsg] = useState("");
  const load = useCallback(async () => setMembers(await api.get(`/api/sites/${site.id}/members`)), [site.id]); useEffect(() => { void load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { setMsg(""); try { await fn(); await load(); } catch (e) { setMsg((e as Error).message); } };
  return (
    <Modal label={`Access to ${site.name}`} onClose={onClose}>
      <h2>Who can use {site.name}</h2><p className="muted small">Owners and admins always can. To add someone new, ask an admin to invite them.</p>
      <ul className="list">{members.map((m) => <li key={m.userId}><b>{m.username}</b><select value={m.role} aria-label={`Role for ${m.username}`} onChange={(e) => void act(() => api.put(`/api/users/${m.userId}/sites/${site.id}`, { role: e.target.value }))}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        <Button variant="danger" onClick={() => void act(() => api.del(`/api/users/${m.userId}/sites/${site.id}`))}>Remove</Button></li>)}{!members.length && <li className="muted">Nobody else yet.</li>}</ul>
      {msg && <p className="error" role="alert">{msg}</p>}
      <h3>Activity on this site</h3><AuditView endpoint={`/api/sites/${site.id}/audit-log`} admin={false} />
      <div className="row mt-4"><Button onClick={onClose}>Close</Button></div>
    </Modal>
  );
}
