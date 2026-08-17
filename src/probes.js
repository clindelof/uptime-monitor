import { resolve4, resolve6 } from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";

export async function probeHttp(check, timeoutMs, fetchImplementation = fetch) {
  const started = performance.now();
  const response = await fetchImplementation(check.url, { method: check.method, headers: check.headers, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  return { latencyMs: performance.now() - started, status: response.status, finalUrl: response.url || check.url, body: check.method === "HEAD" ? "" : await response.text() };
}

export async function probeTcp(check, timeoutMs) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: check.host, port: check.port });
    const timer = setTimeout(() => socket.destroy(new Error("TCP connection timed out")), timeoutMs);
    socket.once("connect", () => { clearTimeout(timer); const latencyMs = performance.now() - started; socket.end(); resolve({ latencyMs }); });
    socket.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}

export async function probeDns(check) {
  const started = performance.now();
  const results = await Promise.allSettled([resolve4(check.host), resolve6(check.host)]);
  const addresses = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  if (!addresses.length) throw new Error(`No A or AAAA records resolved for ${check.host}`);
  return { latencyMs: performance.now() - started, addresses };
}

export async function probeTls(check, timeoutMs) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: check.host, port: check.port, servername: check.host, rejectUnauthorized: true });
    const timer = setTimeout(() => socket.destroy(new Error("TLS handshake timed out")), timeoutMs);
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      const certificate = socket.getPeerCertificate();
      const validTo = new Date(certificate.valid_to);
      const certificateDaysRemaining = Math.floor((validTo.getTime() - Date.now()) / 86400000);
      const latencyMs = performance.now() - started;
      socket.end();
      resolve({ latencyMs, certificateDaysRemaining, validTo: validTo.toISOString(), authorized: socket.authorized });
    });
    socket.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}

export function probe(check, timeoutMs) {
  if (check.type === "http") return probeHttp(check, timeoutMs);
  if (check.type === "tcp") return probeTcp(check, timeoutMs);
  if (check.type === "dns") return probeDns(check);
  return probeTls(check, timeoutMs);
}
