// Runs the room's authoritative game in a Web Worker on the host's computer, so the
// 60 Hz loop keeps going even when the host's tab is in the background.
//   main -> worker: {type:'init', code} | {type:'connect', id} | {type:'msg', id, m} | {type:'disconnect', id}
//   worker -> main: {type:'send', id, m}
import { Room } from './shared/room.js';
import { DT } from './shared/sim.js';

let room = null;
let last = 0, acc = 0;

self.onmessage = ({ data }) => {
  switch (data.type) {
    case 'init':
      room = new Room(data.code);
      last = performance.now();
      setInterval(loop, 1000 / 120);
      break;
    case 'connect': room && room.connect(data.id, m => self.postMessage({ type: 'send', id: data.id, m })); break;
    case 'msg': room && room.handle(data.id, data.m); break;
    case 'disconnect': room && room.disconnect(data.id); break;
  }
};

function loop() {
  const now = performance.now();
  acc += Math.min(0.25, (now - last) / 1000);
  last = now;
  // catch up with fixed steps (bounded so a long stall doesn't freeze the host)
  let n = 0;
  while (acc >= DT && n < 15) { room.tick(); acc -= DT; n++; }
  if (n === 15) acc = 0;
}
