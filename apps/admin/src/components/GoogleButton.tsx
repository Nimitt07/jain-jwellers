import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type Session } from "../lib/api";

type GoogleId = {
  initialize: (options: { client_id: string; callback: (answer: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
};

let script: Promise<GoogleId> | null = null;
function loadGoogle() {
  script ??= new Promise<GoogleId>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://accounts.google.com/gsi/client";
    tag.onload = () => resolve((window as unknown as { google: { accounts: { id: GoogleId } } }).google.accounts.id);
    tag.onerror = () => {
      script = null;
      reject(new Error("Google could not be reached."));
    };
    document.head.append(tag);
  });
  return script;
}

/** Google's own button. It appears only once the API has been given a Google client ID. */
export function GoogleButton({ onError, onLogin }: { onError: (text: string) => void; onLogin: (session: Session) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const actions = useRef({ onError, onLogin });
  actions.current = { onError, onLogin };

  useEffect(() => {
    let cancelled = false;
    async function show() {
      const { googleClientId } = await api<{ googleClientId: string | null }>("/auth/options");
      if (!googleClientId || cancelled) return;
      const google = await loadGoogle();
      if (cancelled || !box.current) return;
      google.initialize({
        client_id: googleClientId,
        callback: ({ credential }) => {
          api<Session>("/auth/google", { method: "POST", body: { credential } })
            .then((session) => actions.current.onLogin(session))
            .catch((error) => actions.current.onError(errorMessage(error)));
        }
      });
      google.renderButton(box.current, {
        theme: "filled_black",
        size: "large",
        text: "continue_with",
        width: Math.min(380, box.current.parentElement?.clientWidth || 300)
      });
      setShown(true);
    }
    // Email sign-in is always there, so a missing Google button is not worth an error message.
    show().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="google-sign-in">
      <div ref={box} />
      {shown ? <p className="login-help">or use your email</p> : null}
    </div>
  );
}
