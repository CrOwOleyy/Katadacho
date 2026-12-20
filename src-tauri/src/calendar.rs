//! Downloads the user's calendar from its secret iCal link. The interface reads the events; only the
//! download is here, because calendar services do not let web pages fetch it.

use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BYTES: usize = 20 * 1024 * 1024;

/// The link to download, or why it cannot be one. The link is a secret: it must travel encrypted.
fn calendar_url(link: &str) -> Result<reqwest::Url, String> {
    let link = link.trim();
    // Calendar apps hand out webcal:// links, which are https:// links with another name.
    let link = match link.strip_prefix("webcal://") {
        Some(rest) => format!("https://{rest}"),
        None => link.to_string(),
    };
    let url = reqwest::Url::parse(&link).map_err(|_| "This is not a link.")?;
    if url.scheme() != "https" {
        return Err("The link must start with https:// or webcal://.".to_string());
    }
    Ok(url)
}

/// The body of an answer, or nothing when it is larger than `max` bytes.
pub async fn read_up_to(mut response: reqwest::Response, max: usize) -> reqwest::Result<Option<Vec<u8>>> {
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if bytes.len() + chunk.len() > max {
            return Ok(None);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(Some(bytes))
}

#[tauri::command]
pub async fn fetch_calendar(url: String) -> Result<String, String> {
    let url = calendar_url(&url)?;
    // `without_url`: the link is a secret, so it never ends up in an error message.
    let failed = |error: reqwest::Error| format!("The calendar could not be downloaded: {}", error.without_url());

    let client = reqwest::Client::builder().timeout(TIMEOUT).https_only(true).build().map_err(failed)?;
    let response = client.get(url).send().await.and_then(|r| r.error_for_status()).map_err(failed)?;
    let bytes = read_up_to(response, MAX_BYTES).await.map_err(failed)?.ok_or("This calendar is too large.")?;
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !text.trim_start_matches('\u{feff}').trim_start().starts_with("BEGIN:VCALENDAR") {
        return Err("This link does not lead to a calendar. Use the secret address in iCal format.".to_string());
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_encrypted_links_are_accepted() {
        assert_eq!(calendar_url(" webcal://example.com/a.ics ").unwrap().as_str(), "https://example.com/a.ics");
        assert!(calendar_url("https://example.com/a.ics").is_ok());
        assert!(calendar_url("http://example.com/a.ics").is_err());
        assert!(calendar_url("file:///C:/a.ics").is_err());
        assert!(calendar_url("my calendar").is_err());
    }
}
