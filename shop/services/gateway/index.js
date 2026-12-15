// Gateway API: the one address customers use. Passes requests to the right service.
import express from "express";
import { Agent, fetch } from "undici";

const VERSION = process.env.APP_VERSION ?? "dev";
const MENU_URL = process.env.MENU_URL ?? "http://menu";
const ORDERS_URL = process.env.ORDERS_URL ?? "http://orders";

// A Kubernetes Service balances connections, not requests. "pipelining: 0" opens a
// new connection each time, so newly added Pods receive traffic straight away.
const dispatcher = new Agent({ pipelining: 0 });

const app = express();
app.use(express.json());

async function forward(res, url, options = {}) {
  try {
    const reply = await fetch(url, { ...options, dispatcher, signal: AbortSignal.timeout(5000) });
    res.status(reply.status).type("json").send(await reply.text());
  } catch {
    res.status(503).json({ error: "Service unavailable, try again soon" });
  }
}

app.get("/", (req, res) => {
  res.json({
    shop: "Coffee Shop",
    environment: process.env.ENVIRONMENT ?? "local",
    version: VERSION,
    pod: process.env.HOSTNAME,
  });
});

app.get("/api/menu", (req, res) => forward(res, `${MENU_URL}/menu`));

app.post("/api/orders", (req, res) =>
  forward(res, `${ORDERS_URL}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req.body ?? {}),
  }),
);

app.get("/api/orders/:id", (req, res) =>
  forward(res, `${ORDERS_URL}/orders/${encodeURIComponent(req.params.id)}`),
);

app.get(["/healthz", "/readyz"], (req, res) => res.json({ status: "ok" }));

// Any error not handled above, such as a request with broken JSON.
app.use((err, req, res, next) => {
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: "The request could not be read" });
  }
  console.error(err.message);
  res.status(500).json({ error: "Something went wrong" });
});

const server = app.listen(8000, () => console.log(`gateway ${VERSION} is listening on 8000`));

// Kubernetes sends SIGTERM before it stops a Pod. Finish current requests, then exit.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
