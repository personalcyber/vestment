import { useEffect, useState } from "react";

export interface ToastMsg { text: string; err?: boolean }

/** Transient message state: `ok("Saved")`, `err(error)`. Clears itself after 6 seconds. Render it with <Toast msg={toast.msg} />. */
export const useToast = () => {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t); } }, [msg]);
  return { msg, ok: (text: string) => setMsg({ text }), err: (e: unknown) => setMsg({ text: (e as Error).message, err: true }) };
};

/** Errors are announced at once (`alert`), successes politely (`status`). */
export function Toast({ msg }: { msg: ToastMsg | null }) {
  return msg ? <div className={msg.err ? "toast err" : "toast"} role={msg.err ? "alert" : "status"}>{msg.text}</div> : null;
}
