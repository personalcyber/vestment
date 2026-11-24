// The editor no longer uses the browser's confirm()/prompt(): it shows its own dialogs (apps/web/src/ui/Dialogs.tsx).
// These helpers drive them from Playwright scripts.
//   await p.click("…opens a prompt…"); await answer(p, "Landing page");   // prompt: type, then OK
//   await p.click("…opens a confirm…"); await answer(p);                  // confirm: OK
//   await answer(p, undefined, { cancel: true });                          // cancel
//   await autoAccept(p, { fallback: "Landing page" });                     // before page.goto: accept every dialog as it appears (call any time after newPage)
const ASK = "[data-ui-ask]";
async function answer(p, text, { cancel = false } = {}) {
  await p.waitForSelector(ASK);
  if (!cancel && text !== undefined && (await p.locator(`${ASK}[data-ui-ask=prompt] input`).count())) await p.fill(`${ASK}[data-ui-ask=prompt] input`, text);
  await p.click(`${ASK} ${cancel ? "[data-ui-cancel]" : "[data-ui-ok]"}`);
  await p.waitForSelector(ASK, { state: "detached" });
}
// Polls the page from Node (not an init script: init scripts also run inside the sandboxed preview iframes, which logs "Blocked script execution").
async function autoAccept(p, { fallback = "" } = {}) {
  const tick = async () => {
    if (p.isClosed()) return;
    try {
      await p.evaluate((fb) => {
        const ask = document.querySelector("[data-ui-ask]"); if (!ask || ask.dataset.uiBusy) return; ask.dataset.uiBusy = "1";
        const input = ask.querySelector("input"); if (input && !input.value && fb) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, fb); input.dispatchEvent(new Event("input", { bubbles: true })); }
        setTimeout(() => ask.querySelector("[data-ui-ok]")?.click(), 30);
      }, fallback);
    } catch { /* navigating or closed */ }
    setTimeout(tick, 60);
  };
  setTimeout(tick, 60);
}
module.exports = { answer, autoAccept };
