//! Number of unread messages in the user's inbox, over IMAP. Nothing else is read: no sender, no subject.
//! The password goes to the Windows Credential Manager and never comes back to the interface.

use std::sync::Arc;
use std::time::Duration;

use rustls::pki_types::ServerName;
use rustls::ClientConfig;
use rustls_platform_verifier::BuilderVerifierExt;
use tauri::State;
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;
use tokio_rustls::TlsConnector;

use crate::settings::SettingsState;

const IMAPS_PORT: u16 = 993;
const TIMEOUT: Duration = Duration::from_secs(20);
/// More than any answer to the three commands used here.
const MAX_ANSWER_BYTES: u64 = 64 * 1024;
const REFUSED: &str =
    "The server refused this address or password. Gmail, Yahoo and iCloud need an app password, made in your account settings.";

/// An IMAP quoted string. Control characters could smuggle in other commands, so they are refused.
fn quoted(text: &str) -> Result<String, String> {
    if !text.chars().all(|c| c.is_ascii() && !c.is_ascii_control()) {
        return Err("The address and the password can only use plain letters, digits and symbols.".to_string());
    }
    Ok(format!("\"{}\"", text.replace('\\', "\\\\").replace('"', "\\\"")))
}

/// The number in `* STATUS INBOX (UNSEEN 3)`.
fn unseen(line: &str) -> Option<u32> {
    let (_, rest) = line.strip_prefix("* STATUS ")?.split_once("UNSEEN ")?;
    rest.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()
}

/// Signs in, asks for the count and leaves.
async fn count_unread(stream: impl AsyncRead + AsyncWrite + Unpin, address: &str, password: &str) -> Result<u32, String> {
    let lost = |error: std::io::Error| format!("The mail server stopped answering: {error}");
    let login = format!("a LOGIN {} {}\r\n", quoted(address)?, quoted(password)?);
    let (reader, mut writer) = tokio::io::split(stream);
    let mut lines = BufReader::new(reader.take(MAX_ANSWER_BYTES)).lines();
    let mut count = None;

    // The greeting comes first, then one answer per command, closed by a line that starts with its tag.
    lines.next_line().await.map_err(lost)?;
    for (command, tag) in [(login.as_str(), "a "), ("b STATUS INBOX (UNSEEN)\r\n", "b ")] {
        writer.write_all(command.as_bytes()).await.map_err(lost)?;
        writer.flush().await.map_err(lost)?;
        loop {
            let line = lines.next_line().await.map_err(lost)?.ok_or("The mail server closed the connection.")?;
            count = unseen(&line).or(count);
            if let Some(status) = line.strip_prefix(tag) {
                if !status.starts_with("OK") {
                    return Err(if tag == "a " { REFUSED } else { "The mail server has no inbox to count." }.to_string());
                }
                break;
            }
        }
    }
    let _ = writer.write_all(b"c LOGOUT\r\n").await;
    let _ = writer.shutdown().await;
    count.ok_or_else(|| "The mail server did not give a count.".to_string())
}

async fn check(server: &str, address: &str, password: &str) -> Result<u32, String> {
    let name = ServerName::try_from(server.to_string()).map_err(|_| "This is not a server name.")?;
    let config = ClientConfig::builder_with_provider(Arc::new(rustls::crypto::aws_lc_rs::default_provider()))
        .with_safe_default_protocol_versions()
        .and_then(|builder| builder.with_platform_verifier())
        .map_err(|e| e.to_string())?
        .with_no_client_auth();

    tokio::time::timeout(TIMEOUT, async {
        let unreachable = |error: std::io::Error| format!("Could not reach {server}: {error}");
        let tcp = TcpStream::connect((server, IMAPS_PORT)).await.map_err(unreachable)?;
        let tls = TlsConnector::from(Arc::new(config)).connect(name, tcp).await.map_err(unreachable)?;
        count_unread(tls, address, password).await
    })
    .await
    .map_err(|_| format!("{server} did not answer in time."))?
}

/// Where the password is kept.
#[cfg(windows)]
mod vault {
    fn entry(address: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new("Katadacho mail", address).map_err(|e| e.to_string())
    }

    pub fn save(address: &str, password: &str) -> Result<(), String> {
        entry(address)?.set_password(password).map_err(|e| e.to_string())
    }

    pub fn load(address: &str) -> Result<String, String> {
        entry(address)?.get_password().map_err(|_| "The password is gone. Connect the mailbox again.".to_string())
    }

    pub fn forget(address: &str) -> Result<(), String> {
        match entry(address)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

// shortcut: Windows only, add the Secret Service backend of `keyring` when Linux gets the mail count.
#[cfg(not(windows))]
mod vault {
    const UNAVAILABLE: &str = "The mail count is only available on Windows for now.";

    pub fn save(_address: &str, _password: &str) -> Result<(), String> {
        Err(UNAVAILABLE.to_string())
    }

    pub fn load(_address: &str) -> Result<String, String> {
        Err(UNAVAILABLE.to_string())
    }

    pub fn forget(_address: &str) -> Result<(), String> {
        Ok(())
    }
}

/// Tries the account, and keeps the password only if it works. Returns the unread count.
#[tauri::command]
pub async fn connect_mail(server: String, address: String, password: String) -> Result<u32, String> {
    let count = check(&server, &address, &password).await?;
    vault::save(&address, &password)?;
    Ok(count)
}

#[tauri::command]
pub fn disconnect_mail(address: String) -> Result<(), String> {
    vault::forget(&address)
}

/// Unread messages of the connected mailbox.
#[tauri::command]
pub async fn count_unread_mail(settings: State<'_, SettingsState>) -> Result<u32, String> {
    let mail = settings.snapshot().mail;
    check(&mail.server, &mail.address, &vault::load(&mail.address)?).await
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A server that answers each received line with the next scripted text, and returns what it received.
    async fn talk(script: &'static [&'static str], password: &str) -> (Result<u32, String>, Vec<String>) {
        let (client, server) = tokio::io::duplex(4096);
        let served = tokio::spawn(async move {
            let (reader, mut writer) = tokio::io::split(server);
            let mut lines = BufReader::new(reader).lines();
            let mut received = Vec::new();
            writer.write_all(b"* OK ready\r\n").await.unwrap();
            for answer in script {
                let Ok(Some(line)) = lines.next_line().await else { break };
                received.push(line);
                writer.write_all(answer.as_bytes()).await.unwrap();
            }
            received
        });
        let result = count_unread(client, "me@example.com", password).await;
        (result, served.await.unwrap())
    }

    #[tokio::test]
    async fn the_unread_count_is_read() {
        let script = &["* CAPABILITY IMAP4rev1\r\na OK done\r\n", "* STATUS \"INBOX\" (UNSEEN 12)\r\nb OK done\r\n"];
        let (count, received) = talk(script, r#"pa"ss\word"#).await;
        assert_eq!(count, Ok(12));
        assert_eq!(received[0], r#"a LOGIN "me@example.com" "pa\"ss\\word""#);
    }

    #[tokio::test]
    async fn a_refused_password_is_explained() {
        let (count, _) = talk(&["a NO [AUTHENTICATIONFAILED] Invalid credentials\r\n"], "wrong").await;
        assert_eq!(count, Err(REFUSED.to_string()));
    }

    #[tokio::test]
    #[ignore = "needs the network"]
    async fn a_real_server_is_reached() {
        assert_eq!(check("imap.gmail.com", "nobody@example.invalid", "x").await, Err(REFUSED.to_string()));
    }

    #[test]
    fn commands_cannot_be_smuggled_into_the_password() {
        assert!(quoted("x\"\r\nb DELETE INBOX").is_err());
        assert!(quoted("é").is_err());
    }
}
