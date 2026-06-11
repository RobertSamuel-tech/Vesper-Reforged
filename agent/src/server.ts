/**
 * server.ts
 *
 * HTTP + WebSocket API for the dashboard (ui/). Serves a StatusFeed snapshot
 * (demo-mode data when DEMO_MODE=true; the same shape is intended to be fed
 * by the live orchestrator once wired up).
 *
 * Routes:
 *   GET  /api/status  -> StatusResponse snapshot
 *   GET  /api/events  -> last 50 AgentEvents, newest first
 *   POST /api/halt    -> emergency stop, returns updated RiskStatus
 *   WS   /ws          -> streams each AgentEvent as it occurs
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import { logger } from "./logger.js";
import { StatusFeed } from "./demo/statusFeed.js";

const PORT = Number(process.env.PORT ?? 3001);

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(payload);
}

/** Starts the HTTP + WebSocket server, returning the underlying http.Server. */
export function startServer(feed: StatusFeed = new StatusFeed(), port = PORT) {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/api/status") {
      sendJson(res, 200, feed.getStatus());
      return;
    }

    if (req.method === "GET" && url.startsWith("/api/events")) {
      sendJson(res, 200, feed.getEvents());
      return;
    }

    if (req.method === "POST" && url === "/api/halt") {
      const risk = feed.halt();
      logger.warn("server: emergency halt requested via POST /api/halt");
      sendJson(res, 200, { risk });
      return;
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    sendJson(res, 404, { error: "not found" });
  });

  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket) => {
    socket.send(JSON.stringify({ type: "status", data: feed.getStatus() }));
  });
  feed.onEvent((event) => {
    const message = JSON.stringify({ type: "event", data: event });
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN) client.send(message);
    }
  });

  server.listen(port, () => {
    logger.info(`server: listening on http://localhost:${port} (mode=${feed.getStatus().mode})`);
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
