// Menu API: knows what we sell and what it costs.
import express from "express";

const VERSION = process.env.APP_VERSION ?? "dev";

const MENU = {
  espresso: 60,
  latte: 80,
  cappuccino: 80,
  mocha: 90,
};

const app = express();

app.get("/menu", (req, res) => {
  res.json({ version: VERSION, items: MENU });
});

app.get("/menu/:item", (req, res) => {
  const { item } = req.params;
  if (!Object.hasOwn(MENU, item)) {
    return res.status(404).json({ error: `We don't sell ${item}` });
  }
  res.json({ item, price: MENU[item] });
});

app.get(["/healthz", "/readyz"], (req, res) => res.json({ status: "ok" }));

const server = app.listen(8000, () => console.log(`menu ${VERSION} is listening on 8000`));

// Kubernetes sends SIGTERM before it stops a Pod. Finish current requests, then exit.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
