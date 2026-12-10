import { createServer, type Server, type Socket } from "node:net";

/** A minimal SMTP server for tests: accepts AUTH PLAIN/LOGIN, records each message, and can refuse recipients. */
export interface Mail { from: string; to: string[]; data: string; auth: string | null }
export async function smtpMock() {
  const mails: Mail[] = []; const state = { refuse: false, requireAuth: null as null | { user: string; pass: string } };
  const socks = new Set<Socket>();
  const server: Server = createServer((sock: Socket) => {
    socks.add(sock); sock.on("close", () => socks.delete(sock));
    let cur: Mail = { from: "", to: [], data: "", auth: null }; let inData = false; let buf = ""; let authed: string | null = null; let loginStep = 0;
    const say = (s: string) => sock.write(s + "\r\n"); say("220 mock ESMTP");
    sock.on("data", (d) => {
      buf += d.toString("latin1");
      for (;;) {
        if (inData) { const i = buf.indexOf("\r\n.\r\n"); if (i < 0) return; cur.data = buf.slice(0, i); buf = buf.slice(i + 5); inData = false; mails.push({ ...cur, auth: authed }); cur = { from: "", to: [], data: "", auth: null }; say("250 queued"); continue; }
        const i = buf.indexOf("\r\n"); if (i < 0) return; const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (loginStep === 1) { loginStep = 2; say("334 UGFzc3dvcmQ6"); authed = Buffer.from(line, "base64").toString(); continue; }
        if (loginStep === 2) { loginStep = 0; authed += ":" + Buffer.from(line, "base64").toString(); say("235 ok"); continue; }
        const cmd = line.toUpperCase();
        if (cmd.startsWith("EHLO") || cmd.startsWith("HELO")) { say("250-mock"); say("250 AUTH PLAIN LOGIN"); }
        else if (cmd.startsWith("AUTH PLAIN")) { const [, user, pass] = Buffer.from(line.split(" ")[2] ?? "", "base64").toString().split("\0"); authed = `${user}:${pass}`; if (state.requireAuth && (user !== state.requireAuth.user || pass !== state.requireAuth.pass)) say("535 bad credentials"); else say("235 ok"); }
        else if (cmd.startsWith("AUTH LOGIN")) { loginStep = 1; say("334 VXNlcm5hbWU6"); }
        else if (cmd.startsWith("MAIL FROM")) { cur.from = line.slice(10).replace(/[<>]/g, "").trim(); say("250 ok"); }
        else if (cmd.startsWith("RCPT TO")) { if (state.refuse) say("550 mailbox unavailable"); else { cur.to.push(line.slice(8).replace(/[<>]/g, "").trim()); say("250 ok"); } }
        else if (cmd === "DATA") { inData = true; say("354 go"); }
        else if (cmd === "QUIT") { say("221 bye"); sock.end(); }
        else say("250 ok");
      }
    });
    sock.on("error", () => {});
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { port: (server.address() as { port: number }).port, mails, state, close: () => new Promise<void>((r) => { server.close(() => r()); for (const k of socks) k.destroy(); }) };
}
