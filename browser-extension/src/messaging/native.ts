import { ext, detectBrowser, extensionVersion } from "./webext";
import {
  asError,
  isResponse,
  makeEnvelope,
  NATIVE_HOST,
  PROTOCOL_VERSION,
  TYPES,
  type MessageType,
  type ProtocolError,
} from "./protocol";

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: ProtocolError) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class NativeLink {
  private port: chrome.runtime.Port | null = null;
  private pending = new Map<string, Pending>();

  connect(): void {
    if (this.port) return;
    try {
      this.port = ext.runtime.connectNative(NATIVE_HOST);
      this.port.onMessage.addListener((msg) => this.onMessage(msg));
      this.port.onDisconnect.addListener(() => {
        this.port = null;
        for (const [id, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject({ code: "HOST_DISCONNECTED", message: "Grabit native messaging host disconnected." });
          this.pending.delete(id);
        }
      });

      // Handshake
      void this.handshake();
    } catch {
      this.port = null;
    }
  }

  private handshake(): Promise<void> {
    const port = this.port;
    if (!port) return Promise.reject({ code: "HOST_UNAVAILABLE", message: "Grabit is not connected." });
    const envelope = makeEnvelope(TYPES.hello, {
      browser: detectBrowser(),
      extensionVersion: extensionVersion(),
    });

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(envelope.id);
        reject({ code: "TIMEOUT", message: "Grabit handshake timed out." });
      }, 5_000);
      this.pending.set(envelope.id, {
        resolve: () => resolve(),
        reject,
        timer,
      });
      try {
        port.postMessage(envelope);
      } catch {
        clearTimeout(timer);
        this.pending.delete(envelope.id);
        reject({ code: "HOST_UNAVAILABLE", message: "Grabit is not connected." });
      }
    });
  }

  request<T>(type: MessageType, payload: unknown, timeoutMs = 15_000): Promise<T> {
    this.connect();
    const port = this.port;
    if (!port) {
      return Promise.reject({
        code: "HOST_UNAVAILABLE",
        message: "Grabit desktop app is not open. Start Grabit or run Connect Browser.",
      });
    }
    const envelope = makeEnvelope(type, payload);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(envelope.id);
        reject({ code: "TIMEOUT", message: "Grabit did not respond." });
      }, timeoutMs);
      this.pending.set(envelope.id, {
        resolve: (response) => resolve(response as T),
        reject,
        timer,
      });
      try {
        port.postMessage(envelope);
      } catch {
        clearTimeout(timer);
        this.pending.delete(envelope.id);
        reject({ code: "HOST_UNAVAILABLE", message: "Grabit is not connected." });
      }
    });
  }

  private onMessage(message: unknown) {
    if (!isResponse(message) || message.v !== PROTOCOL_VERSION) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(message.id);
    if (message.ok) {
      pending.resolve(message.payload);
    } else {
      pending.reject(asError(message.error));
    }
  }
}

export const native = new NativeLink();
