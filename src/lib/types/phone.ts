export interface PhoneDevice {
  id: string;
  name: string;
  pairedAtMs: number;
  lastSeenMs: number | null;
}

export interface SharedFile {
  id: string;
  name: string;
  size: number;
  createdMs: number;
}

export interface PhoneStatus {
  running: boolean;
  port: number | null;
  pcName: string;
  addresses: string[];
  inbox: string;
  devices: PhoneDevice[];
  outbox: SharedFile[];
  error: string | null;
}

export interface PairingCode {
  uri: string;
  /** The QR code as an SVG image. */
  svg: string;
  expiresInSeconds: number;
}

/** A phone that asks to be paired and waits for the user's answer. */
export interface PairRequest {
  id: number;
  name: string;
}
