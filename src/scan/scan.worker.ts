import { createHandler } from './handleRequest';
import type { WorkerRequest } from './messages';

const handle = createHandler((message) => self.postMessage(message));

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  void handle(event.data);
});
