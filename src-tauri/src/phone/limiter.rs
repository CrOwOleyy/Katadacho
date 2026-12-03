//! Slows down guessing. After a few failed attempts, an address is refused for a while.

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MAX_FAILURES: u32 = 5;
const WINDOW: Duration = Duration::from_secs(60);
/// Above this many tracked addresses, the ones that have calmed down are forgotten.
const PRUNE_ABOVE: usize = 256;

#[derive(Default)]
pub struct FailureLimiter {
    /// For each address: failures in the current window, and when the window started.
    entries: Mutex<HashMap<IpAddr, (u32, Instant)>>,
}

impl FailureLimiter {
    pub fn is_blocked(&self, ip: IpAddr, now: Instant) -> bool {
        let entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        entries.get(&ip).is_some_and(|(failures, since)| *failures >= MAX_FAILURES && now < *since + WINDOW)
    }

    pub fn record_failure(&self, ip: IpAddr, now: Instant) {
        let mut entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        if entries.len() > PRUNE_ABOVE {
            entries.retain(|_, (_, since)| now < *since + WINDOW);
        }
        let entry = entries.entry(ip).or_insert((0, now));
        if now >= entry.1 + WINDOW {
            *entry = (0, now);
        }
        entry.0 += 1;
    }

    pub fn record_success(&self, ip: IpAddr) {
        self.entries.lock().unwrap_or_else(|e| e.into_inner()).remove(&ip);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: IpAddr = IpAddr::V4(std::net::Ipv4Addr::new(192, 168, 1, 20));
    const B: IpAddr = IpAddr::V4(std::net::Ipv4Addr::new(192, 168, 1, 21));

    #[test]
    fn a_few_failures_are_tolerated() {
        let limiter = FailureLimiter::default();
        let now = Instant::now();
        for _ in 0..MAX_FAILURES - 1 {
            limiter.record_failure(A, now);
        }
        assert!(!limiter.is_blocked(A, now));
    }

    #[test]
    fn too_many_failures_block_that_address_only() {
        let limiter = FailureLimiter::default();
        let now = Instant::now();
        for _ in 0..MAX_FAILURES {
            limiter.record_failure(A, now);
        }
        assert!(limiter.is_blocked(A, now));
        assert!(!limiter.is_blocked(B, now));
    }

    #[test]
    fn the_block_ends_after_the_window() {
        let limiter = FailureLimiter::default();
        let now = Instant::now();
        for _ in 0..MAX_FAILURES {
            limiter.record_failure(A, now);
        }
        assert!(limiter.is_blocked(A, now + WINDOW - Duration::from_secs(1)));
        assert!(!limiter.is_blocked(A, now + WINDOW));
    }

    #[test]
    fn a_failure_after_the_window_starts_counting_again() {
        let limiter = FailureLimiter::default();
        let now = Instant::now();
        for _ in 0..MAX_FAILURES {
            limiter.record_failure(A, now);
        }
        limiter.record_failure(A, now + WINDOW);
        assert!(!limiter.is_blocked(A, now + WINDOW));
    }

    #[test]
    fn a_success_clears_the_count() {
        let limiter = FailureLimiter::default();
        let now = Instant::now();
        for _ in 0..MAX_FAILURES - 1 {
            limiter.record_failure(A, now);
        }
        limiter.record_success(A);
        limiter.record_failure(A, now);
        assert!(!limiter.is_blocked(A, now));
    }
}
