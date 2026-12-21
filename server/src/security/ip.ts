import { BlockList, isIP } from "node:net";
import { config } from "../config.js";

/**
 * One canonical text form per address, so a rule, the audit log and the
 * request IP compare equal: IPv4-mapped IPv6 becomes plain IPv4, IPv6 is
 * lower-case and compressed. Returns null for anything that is not an IP.
 */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim().toLowerCase();
  if (ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version === 6) {
    try {
      return new URL(`http://[${ip}]`).hostname.slice(1, -1);
    } catch {
      return null;
    }
  }
  return null;
}

function family(ip: string): "ipv4" | "ipv6" {
  return isIP(ip) === 6 ? "ipv6" : "ipv4";
}

/**
 * Addresses that can never be blocked, also when a rule for them is in the
 * database: loopback, the unspecified address and the reverse proxy
 * (TRUST_PROXY). Blocking the proxy would block everyone.
 */
const neverBlock = new BlockList();
neverBlock.addSubnet("127.0.0.0", 8, "ipv4");
neverBlock.addAddress("0.0.0.0", "ipv4");
neverBlock.addAddress("::1", "ipv6");
neverBlock.addAddress("::", "ipv6");
for (const entry of config.trustProxy || []) {
  const [address, prefix] = entry.split("/");
  const ip = normalizeIp(address);
  if (!ip) continue;
  if (prefix !== undefined) neverBlock.addSubnet(ip, Number(prefix), family(ip));
  else neverBlock.addAddress(ip, family(ip));
}

export function isProtectedIp(ip: string): boolean {
  try {
    return neverBlock.check(ip, family(ip));
  } catch {
    return false;
  }
}
