import { useState } from "react";
import { closed, opened, toggled, withState, type Dialog } from "./dialogs.ts";

/** Which of the editor's panels and dialogs are open (see dialogs.ts). */
export function useDialogs() {
  const [on, setOn] = useState<ReadonlySet<Dialog>>(new Set());
  return {
    isOpen: (d: Dialog) => on.has(d),
    open: (d: Dialog) => setOn((s) => opened(s, d)),
    close: (d: Dialog) => setOn((s) => closed(s, d)),
    toggle: (d: Dialog) => setOn((s) => toggled(s, d)),
    set: (d: Dialog, isOpen: boolean) => setOn((s) => withState(s, d, isOpen)),
  };
}
