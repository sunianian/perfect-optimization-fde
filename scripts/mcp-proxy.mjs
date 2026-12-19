#!/usr/bin/env node
/**
 * DSH <-> probably-stolen-mcp 的本地透明 stdio 代理。
 *
 * 它逐字节转发 MCP JSON-RPC，不改变工具结果；同时把工具调用期间的状态、
 * get_live_shop / get_shop_report 的观察值和晨报事件送到 FDE 控制台。
 *
 * 用法：把 DSH 的 probably-stolen MCP 命令从 `npx -y probably-stolen-mcp`
 * 改为 `node D:\...\fde-console\scripts\mcp-proxy.mjs`。
 *
 * 环境变量：
 *   FDE_CONSOLE_URL   默认 http://127.0.0.1:8787
 *   FDE_INGEST_TOKEN  如果本地控制台设置了 token，则保持一致
 *   FDE_MCP_COMMAND   默认 npx
 *   FDE_MCP_ARGS      默认 ["-y","probably-stolen-mcp@0.16.1"] 的 JSON 数组
 *   PROBABLY_STOLEN_READ_ONLY  原样传给 probably-stolen-mcp（=1 即只读）
 */
import { spawn } from "node:child_process";

const CONSOLE_URL = (process.env.FDE_CONSOLE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
const TOKEN = process.env.FDE_INGEST_TOKEN || "";
const MCP_COMMAND = process.env.FDE_MCP_COMMAND || "npx";
let MCP_ARGS = ["-y", "probably-stolen-mcp@0.16.1"];
if (process.env.FDE_MCP_ARGS) {
  try {
    const parsed = JSON.parse(process.env.FDE_MCP_ARGS);
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) MCP_ARGS = parsed;
  } catch {
    console.error("[fde-mcp-proxy] FDE_MCP_ARGS must be a JSON string array; using default.");
  }
}

const STATUS_BY_TOOL = {
  get_live_shop: { state: "READING", label: "正在核对局面", line: "先看最新账单：现金、顾客和可做的动作。" },
  get_shop_report: { state: "READING", label: "正在读晨报", line: "活动、房租、夜服成本，我先把真数字对一遍。" },
  list_live_inventory: { state: "READING", label: "正在查库存", line: "按最新的格子快照找货，不用旧位置。" },
  call_next_customer: { state: "RECEIVING", label: "正在叫下一位", line: "让下一位客人到柜台来。先读清他想要什么。" },
  complete_trade: { state: "NEGOTIATING", label: "正在成交", line: "核对报价和令牌，再按确认。" },
  bargain: { state: "NEGOTIATING", label: "正在议价", line: "先看成功的概率，再问老板签不签。" },
  dialogue_action: { state: "TALKING", label: "正在接话", line: "按当前对话的选项回应，价格不确定就停。" },
  use_item_on_item: { state: "BUSY", label: "正在用道具", line: "把道具用在正确的那一件上，做完回读。" },
  move_item: { state: "BUSY", label: "正在整理物品", line: "按最新回包里的位置和 ID 搬。" },
  end_day: { state: "CLOSING", label: "正在过夜", line: "只在老板明确批准后，才睡过这一夜。" },
  capture_screen: { state: "BUSY", label: "正在截图", line: "只截需要给老板看的那一帧。" },
};

const seenEvents = new Map();
const seenShopReports = new Set();
const pending = new Map();
let lastObservation = "";
let lastInventoryKey = "";
let consoleWarned = false;
let stdinBuffer = "";
let stdoutBuffer = "";

function postEvent(event) {
  if (!event || typeof event !== "object") return;
  const headers = { "content-type": "application/json" };
  if (TOKEN) headers.authorization = `Bearer ${TOKEN}`;
  fetch(`${CONSOLE_URL}/api/ingest`, {
    method: "POST",
    headers,
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(1000),
  })
    .then((res) => {
      if (!res.ok && !consoleWarned) {
        consoleWarned = true;
        console.error(`[fde-mcp-proxy] console responded HTTP ${res.status}; continuing MCP untouched.`);
      }
    })
    .catch(() => {
      if (!consoleWarned) {
        consoleWarned = true;
        console.error(`[fde-mcp-proxy] console not reachable at ${CONSOLE_URL}; events not recorded.`);
      }
    });
}

function postStatus(status) {
  postEvent({ type: "status", ...status });
}

const SHOP_REPORT_FIELDS = [
  "storeAttractiveness",
  "trashAttractivenessPenalty",
  "commissaryTokens",
  "queuedCustomers",
  "rentAmount",
  "rentIsActive",
  "nightlyServicesCost",
  "nightlyServices",
  "wildFavor",
  "propertyPrice",
  "propertyPaid",
  "mortgageActive",
  "mortgagePaymentsLeft",
  "mortgagePayment",
  "mortgagePayoffAmount",
  "activePerks",
  "wantedPosters",
  "clientele",
  "requests",
  "exchangeOffers",
  "nightlyReport",
  "landlordNotice",
  "propertyNotice",
  "marketplaceRequestsUnlocked",
  "exchangeUnlocked",
  "reportOpen",
  "shopState",
  "hasCustomer",
  "customerName",
  "customerIntent",
  "customerBudget",
];

function recordShopReport(data, source) {
  const snapshot = {};
  for (const field of SHOP_REPORT_FIELDS) {
    if (data[field] !== undefined && data[field] !== null) snapshot[field] = data[field];
  }
  if (data.day !== undefined) snapshot.day = data.day;
  if (Object.keys(snapshot).length <= 1) return;
  const key = JSON.stringify(snapshot);
  if (seenShopReports.has(key)) return;
  seenShopReports.add(key);
  postEvent({ type: "shop.report", source, ...snapshot });
}

function recordInventory(data, source) {
  if (!Array.isArray(data.inventoryItems)) return;
  const containersById = new Map(
    (Array.isArray(data.inventoryContainers) ? data.inventoryContainers : []).map((c) => [c.containerId, c.name]),
  );
  const snapshot = {
    items: data.inventoryItems.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      container: containersById.get(item.containerId) || "",
      category: item.category || "",
      important: item.important === true,
      inspectable: item.inspectable === true,
      machinePart: item.machinePart || "",
    })),
    containers: [...containersById.values()].filter(Boolean),
  };
  if (!snapshot.items.length) return;
  const key = JSON.stringify(snapshot);
  if (key === lastInventoryKey) return;
  lastInventoryKey = key;
  postEvent({ type: "inventory.snapshot", source, ...snapshot });
}

function resultData(message) {
  if (!message?.result) return null;
  if (message.result.structuredContent && typeof message.result.structuredContent === "object") {
    return message.result.structuredContent;
  }
  const text = message.result.content?.find((part) => part.type === "text")?.text;
  if (text) {
    try {
      return JSON.parse(text);
    } catch {
      return { message: text };
    }
  }
  return null;
}

function handleToolResult(pendingCall, message) {
  const { name, startedAt } = pendingCall;
  const elapsedMs = Math.round(performance.now() - startedAt);
  const data = resultData(message);
  const errorMessage =
    message.error?.message ||
    (message.result?.isError ? data?.message || "tool reported isError" : "");

  if (errorMessage) {
    postEvent({
      type: "alert",
      level: "warn",
      message: `MCP 工具失败：${name}`,
      detail: String(errorMessage).slice(0, 500),
    });
    return;
  }

  if (data?.ok === false) {
    postEvent({
      type: "alert",
      level: "warn",
      message: `游戏拒绝了：${name}`,
      detail: String(data.message || "操作未完成").slice(0, 500),
    });
    return;
  }

  if (name === "get_live_shop" && data) {
    const snapshot = {
      day: data.day,
      credits: data.credits,
      daysUntilRent: data.daysUntilRent,
    };
    const key = JSON.stringify(snapshot);
    if (key !== lastObservation) {
      lastObservation = key;
      postEvent({ type: "observation", ...snapshot, source: "mcp-proxy · get_live_shop" });
    }
    recordShopReport(data, "mcp-proxy · get_live_shop");
  }

  if (name === "get_shop_report" && data) {
    recordShopReport(data, "mcp-proxy · get_shop_report");
    if (data.totalWealth !== undefined) {
      postEvent({
        type: "observation",
        totalWealth: data.totalWealth,
        source: "mcp-proxy · get_shop_report",
      });
    }
    for (const row of Array.isArray(data.reportEvents) ? data.reportEvents : []) {
      const id = String(row.eventId || row.name || "");
      if (!id) continue;
      const normalized = {
        eventId: id,
        name: row.name || id,
        kind: row.kind || "",
        description: row.description || "",
        priceEffects: row.priceEffects || "",
        firstDay: row.firstDay,
        lastDay: row.lastDay,
      };
      const hash = JSON.stringify(normalized);
      if (seenEvents.get(id) === hash) continue;
      seenEvents.set(id, hash);
      postEvent({ type: "event.observed", ...normalized });
    }
  }

  if (name === "list_live_inventory" && data) {
    recordInventory(data, "mcp-proxy · list_live_inventory");
  }

  // Every call gets a compact, timestamped trace in the activity feed. This is not
  // counted as a "decision saved time" event—that needs a human baseline record.
  const title = `MCP ✓ ${name}`;
  const detail = [
    data?.message ? String(data.message).slice(0, 220) : "",
    `${elapsedMs} ms`,
  ].filter(Boolean).join(" · ");
  postEvent({ type: "note", title, detail });
}

function handleParentLine(line) {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.method === "tools/call" && msg.id !== undefined) {
    const name = String(msg.params?.name || "unknown");
    pending.set(String(msg.id), { name, arguments: msg.params?.arguments || {}, startedAt: performance.now() });
    const status = STATUS_BY_TOOL[name] || {
      state: "BUSY",
      label: `正在运行 ${name}`,
      line: `FDE 正在调用 ${name}。`,
    };
    postStatus(status);
  }
}

function handleChildLine(line) {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.id !== undefined && pending.has(String(msg.id)) && (msg.result || msg.error)) {
    const call = pending.get(String(msg.id));
    pending.delete(String(msg.id));
    handleToolResult(call, msg);
  }
}

const isWindows = process.platform === "win32";
const child = spawn(MCP_COMMAND, MCP_ARGS, {
  stdio: ["pipe", "pipe", "pipe"],
  shell: isWindows,
  env: process.env,
});

child.on("error", (error) => {
  console.error(`[fde-mcp-proxy] failed to start MCP: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  console.error(`[fde-mcp-proxy] MCP exited code=${code ?? "null"} signal=${signal ?? "null"}`);
  process.exitCode = typeof code === "number" ? code : 1;
  process.stdin.pause();
});

child.stderr.on("data", (chunk) => process.stderr.write(chunk));
child.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  stdoutBuffer += chunk.toString("utf8");
  const lines = stdoutBuffer.split("\n");
  stdoutBuffer = lines.pop() || "";
  for (const line of lines) handleChildLine(line);
});
process.stdin.on("data", (chunk) => {
  child.stdin.write(chunk);
  stdinBuffer += chunk.toString("utf8");
  const lines = stdinBuffer.split("\n");
  stdinBuffer = lines.pop() || "";
  for (const line of lines) handleParentLine(line);
});
process.stdin.on("end", () => child.stdin.end());
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    try {
      child.kill(signal);
    } catch {}
  });
}
