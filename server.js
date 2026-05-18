const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const rooms = new Map();
const clients = new Map();

const ASSETS = [
  {
    id: "iron",
    symbol: "IRN",
    name: "Iron Ore",
    sector: "Mining",
    basePrice: 42,
    color: "#68d391"
  },
  {
    id: "crystal",
    symbol: "CRY",
    name: "Quantum Crystal",
    sector: "Research",
    basePrice: 86,
    color: "#9f7aea"
  },
  {
    id: "fuel",
    symbol: "FUE",
    name: "Fuel Cells",
    sector: "Energy",
    basePrice: 64,
    color: "#f6ad55"
  },
  {
    id: "water",
    symbol: "H2O",
    name: "Water Ice",
    sector: "Life Support",
    basePrice: 38,
    color: "#63b3ed"
  }
];

const NEWS = [
  {
    title: "Solar Storm Warning",
    body: "Fuel Cells become more valuable as transport ships need backup power.",
    impacts: { fuel: 18, crystal: -8 }
  },
  {
    title: "New Colony Contract",
    body: "Water Ice demand rises after a new settlement opens.",
    impacts: { water: 20, iron: 8 }
  },
  {
    title: "Mining Automation Breakthrough",
    body: "Iron Ore supply improves. Prices cool down after a short jump.",
    impacts: { iron: -10, crystal: 10 }
  },
  {
    title: "Research Lab Expansion",
    body: "Quantum Crystal orders surge across the sector.",
    impacts: { crystal: 22, fuel: -6 }
  },
  {
    title: "Freight Strike Ends",
    body: "Shipping returns to normal. Fuel eases while raw material movement improves.",
    impacts: { fuel: -12, iron: 12, water: 6 }
  }
];

function makeCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i += 1) {
    code += letters[Math.floor(Math.random() * letters.length)];
  }
  return code;
}

function makeId() {
  return crypto.randomBytes(8).toString("hex");
}

function now() {
  return Date.now();
}

function createRoom(hostName) {
  let code = makeCode();
  while (rooms.has(code)) code = makeCode();

  const hostPin = String(Math.floor(1000 + Math.random() * 9000));
  const prices = {};
  const priceHistory = {};
  ASSETS.forEach((asset) => {
    prices[asset.id] = asset.basePrice;
    priceHistory[asset.id] = [asset.basePrice];
  });

  const room = {
    code,
    hostPin,
    hostName: hostName || "Host",
    status: "lobby",
    round: 1,
    maxRounds: 5,
    roundLengthSeconds: 90,
    roundEndsAt: null,
    createdAt: now(),
    prices,
    priceHistory,
    players: {},
    transactions: [],
    currentNews: {
      title: "Market Opens",
      body: "Trade resources, watch prices, and finish with the highest net worth.",
      impacts: {}
    },
    settings: {
      startingCash: 1000
    }
  };

  rooms.set(code, room);
  return room;
}

function publicRoom(room) {
  const leaderboard = Object.values(room.players)
    .map((player) => ({
      id: player.id,
      name: player.name,
      team: player.team,
      role: player.role,
      cash: player.cash,
      portfolioValue: portfolioValue(room, player),
      netWorth: player.cash + portfolioValue(room, player),
      holdings: player.holdings
    }))
    .sort((a, b) => b.netWorth - a.netWorth);

  return {
    code: room.code,
    hostName: room.hostName,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    roundLengthSeconds: room.roundLengthSeconds,
    roundEndsAt: room.roundEndsAt,
    assets: ASSETS,
    prices: room.prices,
    priceHistory: room.priceHistory,
    players: Object.values(room.players).map((player) => ({
      id: player.id,
      name: player.name,
      team: player.team,
      role: player.role,
      cash: player.cash,
      holdings: player.holdings
    })),
    leaderboard,
    transactions: room.transactions.slice(-16).reverse(),
    currentNews: room.currentNews,
    settings: room.settings
  };
}

function portfolioValue(room, player) {
  return Object.entries(player.holdings || {}).reduce((sum, [assetId, qty]) => {
    return sum + qty * room.prices[assetId];
  }, 0);
}

function sanitizeName(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 28);
}

function getRoom(code) {
  return rooms.get(String(code || "").toUpperCase());
}

function addTransaction(room, text, type = "info") {
  room.transactions.push({
    id: makeId(),
    text,
    type,
    at: new Date().toISOString(),
    round: room.round
  });
  if (room.transactions.length > 120) room.transactions.shift();
}

function pushRoom(room) {
  const data = `event: state\ndata: ${JSON.stringify(publicRoom(room))}\n\n`;
  const roomClients = clients.get(room.code) || new Set();
  for (const res of roomClients) {
    res.write(data);
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function advancePrices(room) {
  const news = NEWS[(room.round - 1) % NEWS.length];
  room.currentNews = news;

  ASSETS.forEach((asset, index) => {
    const impact = news.impacts[asset.id] || 0;
    const wave = Math.round(Math.sin((room.round + index) * 1.7) * 9);
    const drift = Math.round((Math.random() - 0.45) * 14);
    const previous = room.prices[asset.id];
    const next = clamp(previous + impact + wave + drift, 8, 220);
    room.prices[asset.id] = next;
    room.priceHistory[asset.id].push(next);
  });

  addTransaction(room, `${news.title}: prices updated for round ${room.round}.`, "news");
}

function startRoom(room) {
  room.status = "running";
  room.roundEndsAt = now() + room.roundLengthSeconds * 1000;
  addTransaction(room, "Game started. Round 1 is live.", "system");
  pushRoom(room);
}

function pauseRoom(room) {
  room.status = "paused";
  room.roundEndsAt = null;
  addTransaction(room, "Game paused by host.", "system");
  pushRoom(room);
}

function resumeRoom(room) {
  room.status = "running";
  room.roundEndsAt = now() + room.roundLengthSeconds * 1000;
  addTransaction(room, "Game resumed by host.", "system");
  pushRoom(room);
}

function nextRound(room) {
  if (room.status === "ended") return;
  if (room.round >= room.maxRounds) {
    room.status = "ended";
    room.roundEndsAt = null;
    addTransaction(room, "Game ended. Final leaderboard is ready.", "system");
    pushRoom(room);
    return;
  }

  room.round += 1;
  advancePrices(room);
  room.status = "running";
  room.roundEndsAt = now() + room.roundLengthSeconds * 1000;
  addTransaction(room, `Round ${room.round} started.`, "system");
  pushRoom(room);
}

function resetRoom(room) {
  room.status = "lobby";
  room.round = 1;
  room.roundEndsAt = null;
  room.currentNews = {
    title: "Market Opens",
    body: "Trade resources, watch prices, and finish with the highest net worth.",
    impacts: {}
  };

  ASSETS.forEach((asset) => {
    room.prices[asset.id] = asset.basePrice;
    room.priceHistory[asset.id] = [asset.basePrice];
  });

  Object.values(room.players).forEach((player) => {
    player.cash = room.settings.startingCash;
    player.holdings = {};
  });

  room.transactions = [];
  addTransaction(room, "Room reset. Players are back at starting cash.", "system");
  pushRoom(room);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let filePath = path.normalize(path.join(PUBLIC_DIR, url.pathname === "/" ? "index.html" : url.pathname));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendError(res, 403, "Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallbackData) => {
        if (fallbackError) {
          sendError(res, 404, "Not found");
          return;
        }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fallbackData);
      });
      return;
    }

    const ext = path.extname(filePath);
    const contentTypes = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".json": "application/json"
    };
    res.writeHead(200, {
      "Content-Type": contentTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
}

async function handleApi(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean);

  try {
    if (req.method === "POST" && url.pathname === "/api/rooms") {
      const body = await readBody(req);
      const room = createRoom(sanitizeName(body.hostName));
      sendJson(res, 201, { room: publicRoom(room), hostPin: room.hostPin });
      return;
    }

    if (req.method === "POST" && parts[0] === "api" && parts[1] === "rooms" && parts[3] === "join") {
      const room = getRoom(parts[2]);
      if (!room) return sendError(res, 404, "Room not found");

      const body = await readBody(req);
      const name = sanitizeName(body.name);
      if (!name) return sendError(res, 400, "Enter a player name");

      const playerId = body.playerId && room.players[body.playerId] ? body.playerId : makeId();
      const player = room.players[playerId] || {
        id: playerId,
        cash: room.settings.startingCash,
        holdings: {}
      };

      player.name = name;
      player.team = sanitizeName(body.team) || "Solo";
      player.role = sanitizeName(body.role) || "Trader";
      room.players[playerId] = player;

      addTransaction(room, `${player.name} joined as ${player.role}.`, "join");
      pushRoom(room);
      sendJson(res, 200, { player, room: publicRoom(room) });
      return;
    }

    if (req.method === "GET" && parts[0] === "api" && parts[1] === "rooms" && parts.length === 3) {
      const room = getRoom(parts[2]);
      if (!room) return sendError(res, 404, "Room not found");
      sendJson(res, 200, { room: publicRoom(room) });
      return;
    }

    if (req.method === "GET" && parts[0] === "api" && parts[1] === "rooms" && parts[3] === "events") {
      const room = getRoom(parts[2]);
      if (!room) return sendError(res, 404, "Room not found");

      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
      });
      res.write(`event: state\ndata: ${JSON.stringify(publicRoom(room))}\n\n`);

      if (!clients.has(room.code)) clients.set(room.code, new Set());
      clients.get(room.code).add(res);

      req.on("close", () => {
        const roomClients = clients.get(room.code);
        if (roomClients) roomClients.delete(res);
      });
      return;
    }

    if (req.method === "POST" && parts[0] === "api" && parts[1] === "rooms" && parts[3] === "host") {
      const room = getRoom(parts[2]);
      if (!room) return sendError(res, 404, "Room not found");

      const body = await readBody(req);
      if (String(body.hostPin) !== room.hostPin) return sendError(res, 403, "Wrong host PIN");

      const action = parts[4];
      if (action === "start") startRoom(room);
      else if (action === "pause") pauseRoom(room);
      else if (action === "resume") resumeRoom(room);
      else if (action === "next-round") nextRound(room);
      else if (action === "end") {
        room.status = "ended";
        room.roundEndsAt = null;
        addTransaction(room, "Game ended by host.", "system");
        pushRoom(room);
      } else if (action === "reset") resetRoom(room);
      else return sendError(res, 404, "Unknown host action");

      sendJson(res, 200, { room: publicRoom(room) });
      return;
    }

    if (req.method === "POST" && parts[0] === "api" && parts[1] === "rooms" && parts[3] === "trade") {
      const room = getRoom(parts[2]);
      if (!room) return sendError(res, 404, "Room not found");
      if (room.status !== "running") return sendError(res, 400, "Trading is only open while the game is running");

      const body = await readBody(req);
      const player = room.players[body.playerId];
      if (!player) return sendError(res, 404, "Player not found");

      const asset = ASSETS.find((item) => item.id === body.assetId);
      if (!asset) return sendError(res, 404, "Asset not found");

      const quantity = Math.floor(Number(body.quantity || 0));
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999) {
        return sendError(res, 400, "Quantity must be between 1 and 999");
      }

      const price = room.prices[asset.id];
      const total = price * quantity;

      if (body.side === "buy") {
        if (player.cash < total) return sendError(res, 400, "Not enough cash");
        player.cash -= total;
        player.holdings[asset.id] = (player.holdings[asset.id] || 0) + quantity;
        addTransaction(room, `${player.name} bought ${quantity} ${asset.symbol} for $${total}.`, "buy");
      } else if (body.side === "sell") {
        const owned = player.holdings[asset.id] || 0;
        if (owned < quantity) return sendError(res, 400, "Not enough units to sell");
        player.holdings[asset.id] = owned - quantity;
        if (player.holdings[asset.id] === 0) delete player.holdings[asset.id];
        player.cash += total;
        addTransaction(room, `${player.name} sold ${quantity} ${asset.symbol} for $${total}.`, "sell");
      } else {
        return sendError(res, 400, "Trade side must be buy or sell");
      }

      pushRoom(room);
      sendJson(res, 200, { room: publicRoom(room), player });
      return;
    }

    sendError(res, 404, "API route not found");
  } catch (error) {
    sendError(res, 500, error.message || "Server error");
  }
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res);
    return;
  }
  serveStatic(req, res);
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status === "running" && room.roundEndsAt && now() >= room.roundEndsAt) {
      nextRound(room);
    }
  }
}, 1000);

server.listen(PORT, () => {
  console.log(`Space Market Sim running on http://localhost:${PORT}`);
});
