// Orders API: takes orders and stores them in redis.
import express from "express";
import { createClient } from "redis";

const VERSION = process.env.APP_VERSION ?? "dev";
const MENU_URL = process.env.MENU_URL ?? "http://menu";

const db = createClient({
  url: `redis://${process.env.REDIS_HOST ?? "redis"}:6379`,
  disableOfflineQueue: true, // fail straight away while redis is down
  socket: { connectTimeout: 2000, reconnectStrategy: 1000 },
});
db.on("error", (err) => console.error("redis:", err.message));
db.connect().catch((err) => console.error("redis:", err.message));

const app = express();
app.use(express.json());

app.post("/orders", async (req, res) => {
  const { item, quantity = 1 } = req.body ?? {};
  if (typeof item !== "string" || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    return res.status(400).json({ error: "Send an item, and a quantity from 1 to 100" });
  }

  // This service doesn't know prices. It asks the service that does.
  let reply;
  try {
    reply = await fetch(`${MENU_URL}/menu/${encodeURIComponent(item)}`, {
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return res.status(503).json({ error: "The menu service is unavailable" });
  }
  if (reply.status === 404) return res.status(404).json({ error: `We don't sell ${item}` });
  if (!reply.ok) return res.status(503).json({ error: "The menu service is unavailable" });

  const { price } = await reply.json();
  const id = await db.incr("order-number");
  const order = { id, item, quantity, total: price * quantity };
  await db.set(`order:${id}`, JSON.stringify(order));
  res.status(201).json(order);
});

app.get("/orders/:id", async (req, res) => {
  const saved = await db.get(`order:${req.params.id}`);
  if (!saved) return res.status(404).json({ error: `There is no order ${req.params.id}` });
  res.json(JSON.parse(saved));
});

// Alive: the process responds. Ready: it can also reach redis.
app.get("/healthz", (req, res) => res.json({ status: "ok" }));
app.get("/readyz", async (req, res) => {
  await db.ping();
  res.json({ status: "ok" });
});

// Any error not handled above ends up here.
app.use((err, req, res, next) => {
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: "The request could not be read" });
  }
  console.error(err.message);
  res.status(503).json({ error: "Orders are unavailable, try again soon" });
});

const server = app.listen(8000, () => console.log(`orders ${VERSION} is listening on 8000`));

// Kubernetes sends SIGTERM before it stops a Pod. Finish current requests, then exit.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
