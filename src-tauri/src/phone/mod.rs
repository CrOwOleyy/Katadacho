//! Link between this PC and a phone running the Katadacho Android app: files travel both ways over the
//! local network. The protocol is described in `docs/phone-protocol.md`.

mod code;
mod devices;
mod files;
mod identity;
mod limiter;
mod outbox;
mod pairing;
mod server;
mod tls;
