// Web: the shop page customers see. Serves the page and passes /api requests to the gateway.
import express from "express";
import { Agent, fetch } from "undici";

const VERSION = process.env.APP_VERSION ?? "dev";
const GATEWAY_URL = process.env.GATEWAY_URL ?? "http://gateway";
const dispatcher = new Agent({ pipelining: 0 }); // a new connection each time, as in the gateway

const app = express();
app.use(express.static("public"));

// The page shows this, so you can see which environment and Pod answered.
app.get("/info", (req, res) => {
  res.json({
    environment: process.env.ENVIRONMENT ?? "local",
    version: VERSION,
    pod: process.env.HOSTNAME,
  });
});

app.use("/api", express.text({ type: "*/*" }), async (req, res) => {
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  try {
    const reply = await fetch(GATEWAY_URL + req.originalUrl, {
      method: req.method,
      headers: { "content-type": "application/json" },
      body: hasBody ? req.body : undefined,
      dispatcher,
      signal: AbortSignal.timeout(6000),
    });
    res.status(reply.status).type("json").send(await reply.text());
  } catch {
    res.status(503).json({ error: "The shop is unavailable, try again soon" });
  }
});

app.get(["/healthz", "/readyz"], (req, res) => res.json({ status: "ok" }));

const server = app.listen(8000, () => console.log(`web ${VERSION} is listening on 8000`));

// Kubernetes sends SIGTERM before it stops a Pod. Finish current requests, then exit.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
