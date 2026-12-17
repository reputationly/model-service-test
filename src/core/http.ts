import dns from 'node:dns/promises';
import type { LookupAddress, LookupAllOptions, LookupOptions } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { ServiceError, sanitizeMessage } from './errors.js';
import type { RuntimePolicy } from './types.js';

export interface RawHttpResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  stream: AsyncIterable<Buffer>;
}

export interface OpenStreamOptions {
  url: string;
  method: 'POST';
  headers?: Record<string, string>;
  body: string;
  policy: RuntimePolicy;
}

interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

function hostWithoutBrackets(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
}

function isPublicAddress(address: string): boolean {
  try {
    let parsed = ipaddr.parse(address);
    if (parsed.kind() === 'ipv6') {
      const ipv6 = parsed as ipaddr.IPv6;
      if (ipv6.isIPv4MappedAddress()) {
        parsed = ipv6.toIPv4Address();
      }
    }
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

function normalizeAddressFamily(family: number): 4 | 6 {
  return family === 6 ? 6 : 4;
}

async function resolveTarget(
  hostname: string,
  policy: RuntimePolicy,
): Promise<ResolvedAddress[]> {
  const host = hostWithoutBrackets(hostname);
  const ipVersion = net.isIP(host);

  if (ipVersion) {
    const address = ipVersion === 6 ? host : host;
    if (!policy.allowPrivateNetwork && !isPublicAddress(address)) {
      throw new ServiceError('blocked_target', 'The target resolves to a non-public address.');
    }
    return [{ address, family: normalizeAddressFamily(ipVersion) }];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new ServiceError('network', 'The target host name could not be resolved.');
  }

  if (records.length === 0) {
    throw new ServiceError('network', 'The target host name did not resolve to an address.');
  }
  if (!policy.allowPrivateNetwork && records.some((record) => !isPublicAddress(record.address))) {
    throw new ServiceError('blocked_target', 'The target resolves to a non-public address.');
  }
  return records.map((record) => ({
    address: record.address,
    family: normalizeAddressFamily(record.family),
  }));
}

export function parseAndValidateBaseUrl(
  raw: string,
  policy: Pick<RuntimePolicy, 'allowInsecureHttp' | 'allowedPorts'>,
  options: { allowQuery?: boolean } = {},
): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ServiceError('invalid_input', 'The API address is not a valid URL.');
  }
  if (url.username || url.password) {
    throw new ServiceError('invalid_input', 'The API address must not contain credentials.');
  }
  if (url.hash) {
    throw new ServiceError('invalid_input', 'The API address must not contain a fragment.');
  }
  if (url.search && !options.allowQuery) {
    throw new ServiceError('invalid_input', 'The API address must not contain query parameters.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ServiceError('invalid_input', 'Only HTTP and HTTPS API addresses are supported.');
  }
  if (url.protocol === 'http:' && !policy.allowInsecureHttp) {
    throw new ServiceError(
      'insecure_transport',
      'Plain HTTP is not enabled for this deployment. Use an HTTPS address.',
    );
  }
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ServiceError('invalid_input', 'The API address has an invalid port.');
  }
  if (policy.allowedPorts && !policy.allowedPorts.includes(port)) {
    throw new ServiceError('blocked_target', `Port ${port} is not allowed for model tests.`);
  }
  return url;
}

/**
 * Opens an HTTP response without following redirects. Redirects are intentionally
 * treated as errors by the callers instead of being followed implicitly.
 */
export async function openHttpStream(options: OpenStreamOptions): Promise<RawHttpResponse> {
  // Query parameters may be added internally by adapters (for example Gemini's
  // alt=sse). User-supplied base addresses are validated without this option when
  // the run is created.
  const url = parseAndValidateBaseUrl(options.url, options.policy, { allowQuery: true });
  const addresses = await resolveTarget(url.hostname, options.policy);
  const transport = url.protocol === 'https:' ? https : http;
  const body = Buffer.from(options.body, 'utf8');
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));

  const lookup: http.RequestOptions['lookup'] = ((
    _hostname: string,
    lookupOptions: LookupAllOptions | LookupOptions,
    callback: (
      error: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number,
    ) => void,
  ) => {
    if (typeof lookupOptions === 'object' && lookupOptions !== null && 'all' in lookupOptions && lookupOptions.all) {
      callback(
        null,
        addresses.map((item) => ({ address: item.address, family: item.family })),
      );
      return;
    }
    callback(null, addresses[0].address, addresses[0].family);
  }) as http.RequestOptions['lookup'];

  return await new Promise<RawHttpResponse>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let response: http.IncomingMessage | undefined;
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: hostWithoutBrackets(url.hostname),
        port,
        path: `${url.pathname}${url.search}`,
        method: options.method,
        headers: {
          ...options.headers,
          'content-type': 'application/json',
          'content-length': String(body.length),
          accept: 'text/event-stream, application/json',
          'user-agent': 'model-service-test/0.1',
        },
        lookup,
        agent: false,
      },
      (incoming) => {
        response = incoming;
        if (settled) {
          incoming.destroy();
          return;
        }
        settled = true;
        const stream = (async function* () {
          let totalBytes = 0;
          try {
            for await (const chunk of incoming) {
              totalBytes += chunk.length;
              if (totalBytes > options.policy.maxResponseBytes) {
                throw new ServiceError('protocol', 'The target response exceeded the size limit.');
              }
              yield chunk as Buffer;
            }
            if (timedOut) {
              throw new ServiceError('timeout', 'The request exceeded the time limit.');
            }
          } catch (error) {
            if (timedOut) {
              throw new ServiceError('timeout', 'The request exceeded the time limit.');
            }
            if (error instanceof ServiceError) {
              throw error;
            }
            throw new ServiceError('network', 'The response stream was interrupted.');
          } finally {
            clearTimeout(timer);
          }
        })();
        resolve({
          statusCode: incoming.statusCode ?? 0,
          headers: incoming.headers,
          stream,
        });
      },
    );

    const timer = setTimeout(() => {
      timedOut = true;
      if (response) {
        response.destroy();
      } else {
        req.destroy();
      }
    }, options.policy.timeoutMs);

    req.once('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (settled) {
        return;
      }
      settled = true;
      if (timedOut) {
        reject(new ServiceError('timeout', 'The request exceeded the time limit.'));
      } else {
        reject(
          new ServiceError(
            'network',
            `The target could not be reached${error.code ? ` (${error.code})` : ''}.`,
          ),
        );
      }
    });

    req.end(body);
  });
}

export async function readTextLimited(
  stream: AsyncIterable<Buffer>,
  maxBytes: number,
): Promise<string> {
  let total = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new ServiceError('protocol', 'The target response exceeded the size limit.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function safeErrorSummary(value: string): string {
  return sanitizeMessage(value.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]'));
}
