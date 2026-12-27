"use client";

type Widget = {
  render: (element: HTMLElement, options: {
    sitekey: string;
    action: string;
    size: "flexible";
    callback: (token: string) => void;
    "error-callback": () => void;
    "expired-callback": () => void;
    "timeout-callback": () => void;
  }) => string;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Widget } }

let loading: Promise<Widget> | undefined;
function loadWidget(): Promise<Widget> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise<Widget>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(new Error("Verification unavailable. Check your connection and try again."));
    };
    const timer = setTimeout(fail, 15000);
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

let active = false;
// Each submission needs a fresh token. Managed challenges must be visible and interactive.
export async function getTurnstileToken(action: string) {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!sitekey) {
    if (action === "checkout" && process.env.NODE_ENV === "production")
      throw new Error("Checkout verification is unavailable. Please contact support.");
    return undefined;
  }
  if (active) throw new Error("Verification already in progress.");
  active = true;
  try {
    const widget = await loadWidget();
    return await new Promise<string>((resolve, reject) => {
      const dialog = document.createElement("dialog");
      dialog.className = "m-auto w-[360px] max-w-full rounded-xl bg-white p-4 text-center text-slate-900 backdrop:bg-black/50";
      dialog.setAttribute("aria-label", "Security check");
      const container = document.createElement("div");
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancel";
      cancel.className = "mt-3 underline";
      dialog.append(container, cancel);
      let id: string | undefined;
      let done = false;
      const finish = (token?: string) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (token) resolve(token);
        else reject(new Error("Verification incomplete. Please try again."));
        dialog.remove();
        if (id) widget.remove(id);
      };
      const fail = () => finish();
      const timer = setTimeout(fail, 180000);
      cancel.onclick = fail;
      dialog.oncancel = fail;
      try {
        document.body.appendChild(dialog);
        dialog.showModal();
        id = widget.render(container, {
          sitekey, action, size: "flexible", callback: finish,
          "error-callback": fail, "expired-callback": fail, "timeout-callback": fail,
        });
      } catch { fail(); }
    });
  } finally { active = false; }
}
