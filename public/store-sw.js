// Always load live data. Never cache account pages, cart state or checkout.
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    url.origin !== self.location.origin ||
    !/^\/(?:$|(?:store|install|international|account|cart|orders)(?:\/|$))/.test(
      url.pathname,
    )
  )
    return;
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>IlmAI Store offline</title><body style="font:17px system-ui;color:#102341;margin:15vh auto;max-width:26em;padding:24px"><strong style="color:#075bd8">IlmAI Store</strong><h1>You’re offline</h1><p>Reconnect to see current prices, your basket and order status.</p><a href="">Try again</a></body></html>',
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
