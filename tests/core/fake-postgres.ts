import net from "node:net";

const message = (type: string, body = Buffer.alloc(0)) => {
  const head = Buffer.alloc(5);
  head.write(type, 0);
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
};
const ready = message("Z", Buffer.from("I"));
const complete = message("C", Buffer.from("SELECT 0\0"));
const REPLIES: Record<string, Buffer> = {
  Q: Buffer.concat([complete, ready]),
  P: message("1"),
  B: message("2"),
  D: message("n"),
  E: complete,
  S: ready,
};

/** Accepts any login and answers every query with no rows. While `frozen`, open connections get no answer, like dead ones. */
export async function startFakePostgres() {
  const state = { frozen: false };
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    let started = false;
    let buffer = Buffer.alloc(0);
    socket.on("error", () => {});
    socket.on("data", (data) => {
      if (state.frozen) return;
      buffer = Buffer.concat([buffer, data]);
      while (buffer.length >= 5) {
        const size = started ? buffer.readInt32BE(1) + 1 : buffer.readInt32BE(0);
        if (buffer.length < size) return;
        const type = String.fromCharCode(buffer[0]);
        buffer = buffer.subarray(size);
        if (started) {
          if (REPLIES[type]) socket.write(REPLIES[type]);
        } else {
          started = true;
          socket.write(Buffer.concat([message("R", Buffer.alloc(4)), ready]));
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    state,
    url: `postgresql://user:password@127.0.0.1:${port}/test`,
    stop() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}
