import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';

export interface LegacyRequest {
  method?: string;
  path?: string;
  headers: IncomingHttpHeaders;
  body: unknown;
}

/** A status to answer with, no answer at all, or a closed connection. */
export type LegacyBehaviour = number | 'hang' | 'disconnect';

export interface LegacyApiStub {
  url: string;
  requests: LegacyRequest[];
  behaviour: LegacyBehaviour;
  /** Runs while a request is waiting for the answer. */
  onRequest?: () => Promise<void>;
  /** Forgets the requests and answers 201 again. */
  reset(): void;
  stop(): Promise<void>;
}

export async function startLegacyApiStub(): Promise<LegacyApiStub> {
  const server = createServer((request, response) => {
    void (async () => {
      const body = await text(request);
      stub.requests.push({
        method: request.method,
        path: request.url,
        headers: request.headers,
        body: JSON.parse(body) as unknown,
      });
      await stub.onRequest?.();
      if (stub.behaviour === 'disconnect') {
        request.socket.destroy();
      } else if (stub.behaviour !== 'hang') {
        response.writeHead(stub.behaviour, { location: '/elsewhere' }).end();
      }
    })();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  const stub: LegacyApiStub = {
    url: `http://127.0.0.1:${port}`,
    requests: [],
    behaviour: 201,
    reset() {
      stub.requests = [];
      stub.behaviour = 201;
      stub.onRequest = undefined;
    },
    async stop() {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
  return stub;
}
