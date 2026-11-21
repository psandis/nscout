import { connect } from "node:net";
import { format } from "../config/format.js";
import { CONFIG } from "../config/load.js";

export type WhoisQuery = (
  server: string,
  port: number,
  query: string,
  timeout: number,
) => Promise<string>;

/** Plain WHOIS over TCP (RFC 3912): send the query, read until the server closes. */
export const whoisQuery: WhoisQuery = (server, port, query, timeout) =>
  new Promise((resolve, reject) => {
    const socket = connect(port, server);
    let out = "";
    socket.setEncoding("utf8");
    socket.setTimeout(timeout, () => {
      socket.destroy();
      reject(new Error(format(CONFIG.messages.checks.whoisTimeout, { server })));
    });
    socket.on("connect", () => socket.write(`${query}\r\n`));
    socket.on("data", (chunk: string) => {
      out += chunk;
    });
    socket.on("end", () => resolve(out));
    socket.on("error", (err) => reject(err));
  });
