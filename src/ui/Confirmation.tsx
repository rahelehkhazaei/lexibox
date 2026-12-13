import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface Prompt { title: string; message: string; action: string; danger?: boolean }
const ConfirmContext = createContext<((prompt: Prompt) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<Prompt>();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const answer = useRef<((value: boolean) => void) | null>(null);
  const ask = useCallback((value: Prompt) => new Promise<boolean>((resolve) => {
    answer.current?.(false);
    answer.current = resolve;
    setPrompt(value);
  }), []);
  const close = (confirmed: boolean) => {
    dialog.current?.close();
    setPrompt(undefined);
    answer.current?.(confirmed);
    answer.current = null;
  };
  useEffect(() => {
    if (prompt && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      cancel.current?.focus();
    }
  }, [prompt]);

  return <ConfirmContext.Provider value={ask}>{children}
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-message"
      onCancel={(event) => { event.preventDefault(); close(false); }}>
      {prompt && <>
        <h2 id="confirm-title">{prompt.title}</h2><p id="confirm-message">{prompt.message}</p>
        <div className="action-row"><button ref={cancel} className="button secondary" onClick={() => close(false)}>Cancel</button>
          <button className={prompt.danger ? 'button danger' : 'button primary'} onClick={() => close(true)}>{prompt.action}</button></div>
      </>}
    </dialog>
  </ConfirmContext.Provider>;
}

export function useConfirmation() {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('Confirmation provider is unavailable.');
  return ask;
}
