# Phone link protocol (version 1)

How the Katadacho desktop app and the Android app talk to each other. Both sides must follow this
document. Change it first when the protocol changes, and raise the version for breaking changes.

## Goals

- Send images and files from the phone to the PC, and from the PC to the phone.
- No cloud, no account. Everything stays on the local network.
- Off by default. The PC only listens while the feature is enabled.
- A phone must be approved on the PC once. Any phone can be revoked at any time.

## Transport

- HTTPS on a port chosen by the PC (stored in its settings, default range 47000 to 47999).
- The PC makes a self-signed certificate (ECDSA P-256) the first time the feature is enabled.
- The phone does not trust certificate authorities for this connection. It trusts only the
  certificate whose SHA-256 fingerprint it got from the pairing QR code (certificate pinning).
- All request bodies are raw bytes or JSON (`Content-Type: application/json`, UTF-8).

## Discovery

The PC announces itself with mDNS (DNS-SD) while the feature is on:

- Service type: `_katadacho._tcp.local.`
- Instance name: the PC name.
- TXT records: `v=1`, `id=<pc id>`, `fp=<first 16 hex characters of the certificate fingerprint>`.

A paired phone looks for the service whose `id` it knows, and checks that the certificate matches the
pinned fingerprint. If mDNS is blocked by the network, the phone falls back to the addresses saved
at pairing time.

## Pairing

1. The user opens Settings, Phone, and asks to pair a phone. The PC makes a one-time token
   (32 random bytes, base64url) valid for 2 minutes and shows a QR code holding this URL:

   `katadacho://pair?v=1&h=<ip>,<ip>&p=<port>&fp=<sha256 hex>&id=<pc id>&n=<pc name>&t=<token>`

2. The phone scans it and calls `POST /v1/pair` over HTTPS, pinned to `fp`:

   ```json
   { "token": "<token>", "deviceId": "<uuid made by the phone>", "name": "Pixel 8" }
   ```

3. The PC asks the user in the island: "Allow Pixel 8 to send and receive files?"
   The request waits up to 60 seconds for the answer.
4. On approval the PC answers `200` with a device key (32 random bytes, base64url):

   ```json
   { "deviceKey": "<key>", "pcId": "<pc id>", "pcName": "My PC" }
   ```

   On refusal or timeout it answers `403`. A used or expired token gives `401`.
5. The PC keeps only a SHA-256 hash of the key. The phone keeps the key in its secure storage.

## Authentication

Every endpoint except `GET /v1/ping` and `POST /v1/pair` needs the header
`Authorization: Bearer <deviceKey>`. A missing or wrong key gives `401`. Repeated failures from one
address are slowed down.

## Endpoints

### `GET /v1/ping`

No authentication. Answers `{ "app": "katadacho", "protocol": 1, "id": "<pc id>" }`.

### `POST /v1/files`: phone to PC

The body is the file, streamed. Headers:

- `X-File-Name`: the file name, percent-encoded UTF-8.
- `Content-Length`: required. Larger than the size limit gives `413`.

The PC cleans the name (no path, no reserved characters, no reserved Windows names), saves the file
in `Downloads\Katadacho` (never overwriting: `name (2).ext`), and shows a notice in the island.
Answers `201` with `{ "name": "<saved name>", "size": 12345 }`.

### `GET /v1/outbox`: PC to phone, list

Files the user shared with this phone and that are still waiting:

```json
[{ "id": "<id>", "name": "photo.png", "size": 12345, "createdMs": 1760000000000 }]
```

### `GET /v1/outbox/{id}`

Downloads the file. Supports `Range` requests so a download can resume.

### `DELETE /v1/outbox/{id}`

The phone calls this once it has the file. The PC then removes the file from the list. Answers `204`.

### `GET /v1/status`: what the PC is busy with

Read only. The phone asks for it while its app is open, every few seconds:

```json
{
  "t3code": { "state": "connected", "threads": [
    { "id": "<id>", "title": "Fix the login", "project": "web", "status": "working", "event": "<id>", "updatedAt": "<ISO 8601>" }
  ] },
  "activities": [{ "id": 3, "kind": "build", "tool": "Rust", "bytes": null, "total": null, "elapsedSeconds": 65 }],
  "system": {
    "cpu": { "usage": 23.5, "frequencyGhz": 4.2, "temperatureC": null },
    "memory": { "usedGb": 12.1, "totalGb": 32, "percent": 37.8, "swapUsedGb": 0, "swapTotalGb": 4 },
    "disk": { "usedGb": 400, "totalGb": 1000, "readMbS": 1.2, "writeMbS": 0.4 },
    "network": { "downloadMbS": 0.8, "uploadMbS": 0.1 },
    "gpu": { "name": "RTX 4070", "usage": 12, "vramUsedMb": 2100, "vramTotalMb": 12288 },
    "processes": [{ "name": "Code", "pid": 1234, "cpu": 8.5, "memoryMb": 900, "count": 12 }]
  }
}
```

- `t3code.state` is `absent` (not installed), `unpaired`, `closed`, `connected` (with `threads`), or `error`
  (with `error`, a short English message). `status` is one of `approval`, `input`, `working`, `failed`,
  `limited`, `done`, `idle`.
- `activities` are the Live Activities of the island. `kind` is one of `archive`, `convert`, `receive`, `send`,
  `update`, `installUpdate`, `download`, `build`, `install`. `bytes` and `total` are null when unknown. No file
  names, paths or command lines are sent.
- `system` is what the Dashboard tab shows, or null when the PC cannot read it. CPU use and rates cover the time
  since the previous request. `gpu` and `temperatureC` are null when unknown.

Older PCs answer `404`: the phone then shows no status.

### `GET /v1/deck`: buttons the phone can press

Off until the user turns the deck on in the settings of the PC: until then it answers `403`. Otherwise:

```json
{ "buttons": [
  { "id": "media.toggle", "label": "Play / pause", "kind": "action", "icon": null },
  { "id": "app.0", "label": "Spotify", "kind": "app", "icon": "<PNG in base64>" }
] }
```

Built-in ids: `media.previous`, `media.toggle`, `media.next`, `volume.down`, `volume.mute`, `volume.up`,
`pc.lock`. Apps are `app.<n>`, in the order the user put them on the PC. The phone never sends a path or a
command: the PC only runs what is behind an id it lists.

### `POST /v1/deck/{id}`

Presses a button. Answers `204`, `403` when the deck is off, `404` for an id the deck does not list (anymore),
or `500` with the error of the PC.

### `GET /v1/clipboard` and `POST /v1/clipboard`

Off until the user turns clipboard sharing on in the settings of the PC: until then both answer `403`.

- `GET` answers `{ "text": "<text>" }` with the text on the clipboard of the PC, or `{ "text": null }` when it
  holds no text, or a text from a password manager, or one that looks like a secret.
- `POST` takes `{ "text": "<text>" }` (at most 256 KiB) and puts it on the clipboard of the PC. Answers `204`.

## Limits

- File size: 2 GiB by default, adjustable in settings.
- One upload at a time per phone, up to 4 phones paired.
- The PC refuses requests from addresses outside the local network (private IPv4 ranges,
  link-local and loopback).

## Errors

Errors are JSON: `{ "error": "<short English message>" }` with the matching HTTP status.
