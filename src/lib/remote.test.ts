import { describe, expect, it } from "vitest";
import { handleRemote, memoryStore, viewerCode, type PollResponse, type WatchResponse } from "../../api/_remote";
import { pairingHash, parsePairingHash, parseScanned, type Pairing } from "./remote";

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

  it("el código de solo ver lee la pantalla pero no puede mandar órdenes", async () => {
    const store = memoryStore();
    const viewer = await viewerCode(room);
    expect(viewer).not.toBe(room);
    const snapshot = { current: null, idle: "logo", chapter: null, today: [], backgrounds: [], background: null, screens: 1, version: "RVR60" };
    await handleRemote({ op: "publish", room, snapshot }, store, 5000);
    expect(((await handleRemote({ op: "watch", viewer }, store, 6000)).body as WatchResponse).snapshot).toEqual(snapshot);

    expect((await handleRemote({ op: "send", viewer, cmds: [{ id: "v.1", cmd: { type: "clear" } }] }, store)).status).toBe(400);
    // Aunque lo use como si fuera la sala, cae en un buzón que la PC no lee.
    await handleRemote({ op: "send", room: viewer, cmds: [{ id: "v.2", cmd: { type: "clear" } }] }, store);
    expect(((await handleRemote({ op: "poll", room }, store)).body as PollResponse).cmds).toEqual([]);
  });
});

describe("códigos QR por vista", () => {
  const origin = "https://letrasvida.vercel.app";
  const scan = (p: Pairing) => parseScanned(`${origin}/remoto#${pairingHash(p)}`, origin);

  it("cada vista vuelve igual al escanearla", () => {
    const views: Pairing[] = [
      { kind: "control", room },
      { kind: "view", viewer: room, part: null },
      { kind: "view", viewer: room, part: 2 },
    ];
    for (const p of views) expect(scan(p)).toEqual({ pairing: p });
  });

  it("explica por qué un código no sirve", () => {
    expect(parseScanned("WIFI:T:WPA;S:Iglesia;;", origin)).toHaveProperty("error");
    expect(parseScanned(`${origin}/envivo#${room}`, origin)).toHaveProperty("error");
    expect(parseScanned(`https://otra.vercel.app/remoto#${room}`, origin)).toEqual({ error: expect.stringContaining("otra.vercel.app") });
    expect(parsePairingHash("#ver.corto.todo")).toBeNull();
  });
});
