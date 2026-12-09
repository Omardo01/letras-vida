import { describe, expect, it } from "vitest";
import { handleRemote, memoryStore, type PollResponse, type WatchResponse } from "../../api/_remote";

const room = "abcdefghijklmnopqrstuv";

describe("relevo del control remoto", () => {
  it("guarda las órdenes una sola vez aunque el celular las reenvíe", async () => {
    const store = memoryStore();
    await handleRemote({ op: "send", room, cmds: [{ id: "c.1", cmd: { type: "step", delta: 1 } }] }, store, 1000);
    await handleRemote({ op: "send", room, cmds: [{ id: "c.1", cmd: { type: "step", delta: 1 } }, { id: "c.2", cmd: { type: "clear" } }] }, store, 1500);
    const r = (await handleRemote({ op: "poll", room }, store, 1600)).body as PollResponse;
    expect(r.cmds.map((q) => [q.id, q.at])).toEqual([
      ["c.1", 1000],
      ["c.2", 1500],
    ]);
  });

  it("descarta las órdenes de hace más de 10 minutos", async () => {
    const store = memoryStore();
    await handleRemote({ op: "send", room, cmds: [{ id: "viejo", cmd: { type: "clear" } }] }, store, 0);
    await handleRemote({ op: "send", room, cmds: [{ id: "nuevo", cmd: { type: "clear" } }] }, store, 11 * 60 * 1000);
    const r = (await handleRemote({ op: "poll", room }, store)).body as PollResponse;
    expect(r.cmds.map((q) => q.id)).toEqual(["nuevo"]);
  });

  it("rechaza salas cortas y órdenes desconocidas", async () => {
    const store = memoryStore();
    expect((await handleRemote({ op: "poll", room: "corta" }, store)).status).toBe(400);
    expect((await handleRemote({ op: "send", room, cmds: [{ id: "x", cmd: { type: "borrar" } }] }, store)).status).toBe(400);
    expect((await handleRemote({ op: "send", room, cmds: [{ id: "x", cmd: { type: "idle", mode: "fiesta" } }] }, store)).status).toBe(400);
  });

  it("el celular lee la última foto que publicó la PC", async () => {
    const store = memoryStore();
    const snapshot = { current: null, idle: "logo-xmas", chapter: null, today: [], backgrounds: [], background: null, screens: 2, version: "RVR60" };
    await handleRemote({ op: "publish", room, snapshot }, store, 5000);
    const r = (await handleRemote({ op: "watch", room }, store, 6000)).body as WatchResponse;
    expect(r).toEqual({ snapshot, at: 5000, now: 6000 });
  });
});
