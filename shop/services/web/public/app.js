const $ = (id) => document.getElementById(id);
const baht = (amount) => `฿${amount}`;

// Every call goes to this page's own address. The web service passes it to the gateway.
async function api(path, options) {
  let reply;
  try {
    reply = await fetch(path, options);
  } catch {
    throw new Error("Can't reach the shop. Is the tunnel still open?");
  }
  const data = await reply.json().catch(() => ({}));
  if (!reply.ok) throw new Error(data.error ?? "Something went wrong");
  return data;
}

function say(id, text, isError = false) {
  $(id).textContent = text;
  $(id).classList.toggle("error", isError);
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function showOrder(order) {
  document.querySelector(`[data-order="${order.id}"]`)?.remove();
  const row = document.createElement("li");
  row.dataset.order = order.id;
  row.append(
    element("span", "", `#${order.id}`),
    element("span", "name", `${order.quantity} × ${order.item}`),
    element("span", "price", baht(order.total)),
  );
  $("orders").prepend(row);
}

function menuRow(item, price) {
  const row = document.createElement("li");
  const quantity = document.createElement("input");
  Object.assign(quantity, { type: "number", min: 1, max: 100, value: 1 });
  quantity.setAttribute("aria-label", `Quantity of ${item}`);

  const button = element("button", "", "Order");
  button.setAttribute("aria-label", `Order ${item}`);
  button.onclick = async () => {
    if (!quantity.reportValidity()) return;
    button.disabled = true;
    try {
      const order = await api("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item, quantity: quantity.valueAsNumber }),
      });
      showOrder(order);
      say("order-message", `Order ${order.id} is placed.`);
    } catch (err) {
      say("order-message", err.message, true);
    }
    button.disabled = false;
  };

  row.append(element("span", "name", item), element("span", "price", baht(price)), quantity, button);
  return row;
}

let shownMenu = "";
async function refreshMenu() {
  try {
    const { version, items } = await api("/api/menu");
    // Redraw only when something changed, so typed quantities aren't lost.
    const latest = JSON.stringify([version, items]);
    if (latest !== shownMenu) {
      $("menu").replaceChildren(...Object.entries(items).map(([item, price]) => menuRow(item, price)));
      shownMenu = latest;
    }
    say("menu-message", `Menu version ${version}`);
  } catch (err) {
    say("menu-message", err.message, true);
  }
}

async function refreshInfo() {
  try {
    const { environment, version, pod } = await api("/info");
    $("environment").textContent = environment;
    $("environment").hidden = false;
    $("served-by").textContent = `Web version ${version}, served by Pod ${pod}`;
  } catch {
    $("served-by").textContent = "";
  }
}

$("find").onsubmit = async (event) => {
  event.preventDefault();
  const id = $("order-id").value;
  try {
    showOrder(await api(`/api/orders/${id}`));
    say("order-message", `Found order ${id}.`);
  } catch (err) {
    say("order-message", err.message, true);
  }
};

function refresh() {
  refreshMenu();
  refreshInfo();
}
refresh();
setInterval(refresh, 5000);
