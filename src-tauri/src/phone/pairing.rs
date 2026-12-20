//! The two steps that let a new phone in: a one-time token shown in the QR code, then the user's
//! approval on the PC. Neither is stored on disk, so closing the app cancels any pairing in progress.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tokio::sync::oneshot;

use super::devices::new_secret;

/// How long a QR code stays valid.
pub const TOKEN_LIFETIME: Duration = Duration::from_secs(120);
/// How long the user has to answer "Allow this phone?".
pub const APPROVAL_TIMEOUT: Duration = Duration::from_secs(60);

/// The token of the QR code on screen. Only one exists at a time: asking for a new QR code cancels the
/// previous one, and a token works once.
#[derive(Default)]
pub struct PairingToken(Mutex<Option<(String, Instant)>>);

impl PairingToken {
    pub fn issue(&self, now: Instant) -> String {
        let token = new_secret();
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some((token.clone(), now + TOKEN_LIFETIME));
        token
    }

    /// True once for the right token, before it expires. The token is spent either way it is right.
    pub fn redeem(&self, candidate: &str, now: Instant) -> bool {
        let mut current = self.0.lock().unwrap_or_else(|e| e.into_inner());
        match current.as_ref() {
            Some((token, expires)) if now < *expires && same_text(token, candidate) => {
                *current = None;
                true
            }
            Some((_, expires)) if now >= *expires => {
                *current = None;
                false
            }
            _ => false,
        }
    }

    pub fn cancel(&self) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }
}

/// Compares two texts in the same time whatever the first difference is.
fn same_text(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |diff, (x, y)| diff | (x ^ y)) == 0
}

/// Phones waiting for the user's answer. The id links the island prompt to the waiting request.
#[derive(Default)]
pub struct PairingRequests {
    next_id: AtomicU64,
    waiting: Mutex<HashMap<u64, oneshot::Sender<bool>>>,
}

impl PairingRequests {
    pub fn register(&self) -> (u64, oneshot::Receiver<bool>) {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst) + 1;
        let (sender, receiver) = oneshot::channel();
        self.waiting.lock().unwrap_or_else(|e| e.into_inner()).insert(id, sender);
        (id, receiver)
    }

    pub fn forget(&self, id: u64) {
        self.waiting.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
    }

    /// Passes the user's answer on. False when the request is gone (timed out or already answered).
    pub fn answer(&self, id: u64, allow: bool) -> bool {
        let sender = self.waiting.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
        sender.is_some_and(|sender| sender.send(allow).is_ok())
    }

    #[cfg(test)]
    pub fn is_waiting(&self) -> bool {
        !self.waiting.lock().unwrap_or_else(|e| e.into_inner()).is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_token_works_once() {
        let token = PairingToken::default();
        let now = Instant::now();
        let value = token.issue(now);
        assert!(token.redeem(&value, now));
        assert!(!token.redeem(&value, now));
    }

    #[test]
    fn a_wrong_token_is_refused_and_does_not_spend_the_right_one() {
        let token = PairingToken::default();
        let now = Instant::now();
        let value = token.issue(now);
        assert!(!token.redeem("wrong", now));
        assert!(!token.redeem("", now));
        assert!(token.redeem(&value, now));
    }

    #[test]
    fn a_token_expires() {
        let token = PairingToken::default();
        let now = Instant::now();
        let value = token.issue(now);
        assert!(!token.redeem(&value, now + TOKEN_LIFETIME));
        // Once expired it is gone, even if the clock were to go back.
        assert!(!token.redeem(&value, now));
    }

    #[test]
    fn a_new_token_cancels_the_previous_one() {
        let token = PairingToken::default();
        let now = Instant::now();
        let old = token.issue(now);
        let new = token.issue(now);
        assert!(!token.redeem(&old, now));
        assert!(token.redeem(&new, now));
    }

    #[test]
    fn cancelling_removes_the_token() {
        let token = PairingToken::default();
        let now = Instant::now();
        let value = token.issue(now);
        token.cancel();
        assert!(!token.redeem(&value, now));
    }

    #[test]
    fn the_comparison_only_accepts_equal_texts() {
        assert!(same_text("abc", "abc"));
        assert!(!same_text("abc", "abd"));
        assert!(!same_text("abc", "abcd"));
    }

    #[test]
    fn an_answer_reaches_the_waiting_request() {
        let requests = PairingRequests::default();
        let (id, receiver) = requests.register();
        assert!(requests.is_waiting());
        assert!(requests.answer(id, true));
        assert_eq!(receiver.blocking_recv(), Ok(true));
        assert!(!requests.is_waiting());
    }

    #[test]
    fn a_request_can_only_be_answered_once() {
        let requests = PairingRequests::default();
        let (id, _receiver) = requests.register();
        assert!(requests.answer(id, false));
        assert!(!requests.answer(id, true));
        assert!(!requests.answer(999, true));
    }

    #[test]
    fn a_forgotten_request_cannot_be_answered() {
        let requests = PairingRequests::default();
        let (id, receiver) = requests.register();
        requests.forget(id);
        assert!(!requests.answer(id, true));
        assert!(receiver.blocking_recv().is_err());
    }

    #[test]
    fn requests_get_different_ids() {
        let requests = PairingRequests::default();
        let (first, _a) = requests.register();
        let (second, _b) = requests.register();
        assert_ne!(first, second);
    }
}
