"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "./ui/button";

declare global {
  interface Window { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }
}

/** Full-screen camera scanner for EAN-13 book barcodes. Native BarcodeDetector where
 * available, ZXing (loaded on demand) elsewhere, e.g. iOS Safari. */
export function IsbnScanner({ onDetect, onClose }: { onDetect: (isbn: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let controls: { stop: () => void } | null = null;
    const found = (code: string) => {
      if (stopped || !/^(978|979)\d{10}$/.test(code)) return;
      stopped = true;
      onDetect(code);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera isn't available here (it needs HTTPS).");
        if (window.BarcodeDetector) {
          const det = new window.BarcodeDetector({ formats: ["ean_13"] });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
          const v = video.current!;
          v.srcObject = stream;
          await v.play();
          const tick = async () => {
            if (stopped) return;
            try { const r = await det.detect(v); if (r[0]) found(r[0].rawValue); } catch {}
            if (!stopped) setTimeout(tick, 200);
          };
          void tick();
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          const reader = new BrowserMultiFormatReader();
          controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, video.current!, (res) => res && found(res.getText()));
        }
      } catch (e) {
        setError(e instanceof Error && e.name === "NotAllowedError" ? "Camera permission was denied. You can type the ISBN instead." : e instanceof Error ? e.message : "Couldn't start the camera.");
      }
    })();
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); controls?.stop(); };
  }, [onDetect]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan a barcode" className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="safe-t flex items-center justify-between p-4">
        <p className="font-medium">Point at the barcode on the back cover</p>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close scanner" className="text-white hover:bg-white/10"><X className="size-6" /></Button>
      </div>
      <div className="relative flex-1">
        <video ref={video} playsInline muted className="size-full object-cover" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-32 -translate-y-1/2 rounded-2xl border-2 border-white/80" />
        {error && <p role="alert" className="absolute inset-x-6 bottom-10 rounded-2xl bg-black/70 p-4 text-center">{error}</p>}
      </div>
    </div>
  );
}
