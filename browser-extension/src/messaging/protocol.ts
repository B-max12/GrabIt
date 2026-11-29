// Mirror of src-tauri/src/browser/protocol.rs. Every message carries protocol
// version, request id, type, payload, and the native-messaging auth context.
export const PROTOCOL_VERSION = 1;
export const NATIVE_HOST = "app.grabit.desktop";

export const TYPES = {
  hello: "hello",
  ping: "ping",
  download: "download.request",
  analyze: "analyze.request",
  openApp: "open.app",
  status: "status.get",
} as const;
export type MessageType = (typeof TYPES)[keyof typeof TYPES];

export interface Envelope {
  v: number;
  id: string;
  type: MessageType;
  payload?: unknown;
  auth: { channel: "native-messaging" };
}

export interface ProtocolError {
  code: string;
  message: string;
}

export interface ResponseEnvelope {
  v: number;
  id: string;
  ok: boolean;
  type: string;
  payload?: unknown;
  error?: ProtocolError;
}

export function makeEnvelope(type: MessageType, payload?: unknown): Envelope {
  return {
    v: PROTOCOL_VERSION,
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    payload,
    auth: { channel: "native-messaging" },
  };
}

export function isResponse(msg: unknown): msg is ResponseEnvelope {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as Record<string, unknown>;
  return typeof m.v === "number" && typeof m.id === "string" && typeof m.ok === "boolean";
}

export function asError(err: unknown): ProtocolError {
  if (err && typeof err === "object") {
    const e = err as Record<string, unknown>;
    if (typeof e.code === "string" && typeof e.message === "string") {
      return { code: e.code, message: e.message };
    }
  }
  return { code: "UNKNOWN_ERROR", message: "An unexpected error occurred." };
}
