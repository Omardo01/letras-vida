import { useCallback, useEffect, useState } from "react";
import { pairingHash, parsePairingHash, REMOTE_PATH, loadPairing, savePairing, type Pairing } from "./lib/remote";
import { useRemoteClient, useWakeLock } from "./hooks/useRemoteClient";
import { ControlView } from "./components/remote/ControlView";
import { QrScanner } from "./components/remote/QrScanner";
import { ScreensView } from "./components/remote/ScreensView";
import { Welcome } from "./components/remote/Welcome";

/**
 * /remoto — la app del celular. El QR que se escanea dice qué abre: el control
 * en vivo o solo la vista de las teles. Recuerda el último código.
 */
export function RemotePage() {
  const [pairing, setPairing] = useState(loadPairing);
  const [scanning, setScanning] = useState(false);
  const { snapshot, status, send, flash } = useRemoteClient(pairing);
  useWakeLock(Boolean(pairing));

  const pair = useCallback((p: Pairing) => {
    savePairing(p);
    // El enlace sigue al código, para que recargar o compartir la página abra lo mismo.
    window.history.replaceState(null, "", `${REMOTE_PATH}#${pairingHash(p)}`);
    setPairing(p);
  }, []);

  // En Android, escanear con la cámara puede traer el enlace a la app ya abierta.
  useEffect(() => {
    const onHash = () => {
      const p = parsePairingHash(window.location.hash);
      if (p) pair(p);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [pair]);

  const onPaired = useCallback(
    (p: Pairing) => {
      setScanning(false);
      pair(p);
    },
    [pair],
  );
  const onScan = () => setScanning(true);

  return (
    <>
      {!pairing ? (
        <Welcome onScan={onScan} />
      ) : pairing.kind === "control" ? (
        <ControlView key={pairing.room} snapshot={snapshot} status={status} send={send} flash={flash} onScan={onScan} />
      ) : (
        <ScreensView snapshot={snapshot} status={status} part={pairing.part} onPart={(part) => pair({ ...pairing, part })} onScan={onScan} />
      )}
      {scanning && <QrScanner onPaired={onPaired} onClose={() => setScanning(false)} />}
    </>
  );
}
