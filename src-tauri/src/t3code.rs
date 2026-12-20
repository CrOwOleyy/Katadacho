//! State of the agents run by T3 Code on this PC, read from its local server. The user pairs Katadacho with a
//! one-time code, exchanged for a token that can only read: it cannot answer, start or stop an agent.

use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::calendar::read_up_to;
use crate::vault;

/// Where the token is kept.
const VAULT: &str = "Katadacho T3 Code";
const ACCOUNT: &str = "this PC";
const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_BYTES: usize = 32 * 1024 * 1024;
const MAX_THREADS: usize = 50;
/// Version of T3 Code's protocol this file understands.
const PROTOCOL: (&str, &str) = ("x-t3-orchestration-protocol", "2");

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum ThreadStatus {
    // In the order of the list.
    Approval,
    Input,
    Working,
    Failed,
    /// Stopped by the usage limit of the account.
    Limited,
    Done,
    Idle,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Thread {
    id: String,
    title: String,
    project: String,
    status: ThreadStatus,
    /// Changes with each request or run, to tell a new event from one already seen.
    event: String,
    updated_at: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum T3State {
    /// Never used on this PC.
    Absent,
    /// Not paired, or the access has ended.
    Unpaired,
    /// Paired, but T3 Code is closed.
    Closed,
    Connected { threads: Vec<Thread> },
}

#[derive(Deserialize)]
struct Runtime {
    port: u16,
}

#[derive(Deserialize)]
struct Token {
    access_token: String,
}

#[derive(Deserialize)]
struct Snapshot {
    projects: Vec<Project>,
    threads: Vec<Shell>,
}

#[derive(Deserialize)]
struct Project {
    id: String,
    title: String,
}

/// The few fields used here, out of the many T3 Code sends for a thread.
#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Shell {
    id: String,
    project_id: String,
    title: String,
    status: String,
    activity_run_status: Option<String>,
    last_error_class: Option<String>,
    latest_run_id: Option<String>,
    latest_run_quiet: bool,
    pending_runtime_request: Option<Request>,
    pending_background_tasks: Vec<BackgroundTask>,
    lineage: Lineage,
    updated_at: String,
    archived_at: Option<String>,
    deleted_at: Option<String>,
}

#[derive(Deserialize, Clone, Default)]
#[serde(default)]
struct Request {
    id: String,
    kind: String,
}

#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct BackgroundTask {
    kind: String,
    awaited: bool,
    needs_user_action: bool,
}

#[derive(Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Lineage {
    relationship_to_parent: Option<String>,
    side_chat: bool,
    workflow_step: bool,
}

/// Same reading as T3 Code's own list.
fn status_of(shell: &Shell) -> ThreadStatus {
    match shell.pending_runtime_request.as_ref().map(|request| request.kind.as_str()) {
        Some("user_input") => return ThreadStatus::Input,
        None | Some("auth_refresh") => {}
        Some(_) => return ThreadStatus::Approval,
    }
    let tasks = &shell.pending_background_tasks;
    if tasks.iter().any(|task| task.needs_user_action) {
        return ThreadStatus::Input;
    }
    // Commands and monitors left running, like a dev server, do not keep an agent busy.
    let waits = tasks.iter().any(|task| task.awaited || !matches!(task.kind.as_str(), "command" | "monitor"));
    match shell.activity_run_status.as_deref().unwrap_or(&shell.status) {
        "preparing" | "queued" | "starting" | "running" | "waiting" => ThreadStatus::Working,
        "failed" if shell.last_error_class.as_deref() == Some("usage_limit") => ThreadStatus::Limited,
        "failed" => ThreadStatus::Failed,
        _ if waits => ThreadStatus::Working,
        "completed" if !shell.latest_run_quiet => ThreadStatus::Done,
        _ => ThreadStatus::Idle,
    }
}

fn threads_of(snapshot: Snapshot) -> Vec<Thread> {
    let project_title = |id: &str| snapshot.projects.iter().find(|p| p.id == id).map(|p| p.title.clone());
    let mut threads: Vec<Thread> = snapshot
        .threads
        .iter()
        .filter(|shell| shell.archived_at.is_none() && shell.deleted_at.is_none())
        .filter_map(|shell| {
            let status = status_of(shell);
            // Subagents and side chats live inside another thread: they only matter when they wait for the user.
            let lineage = &shell.lineage;
            let nested =
                lineage.relationship_to_parent.as_deref() == Some("subagent") || lineage.side_chat || lineage.workflow_step;
            if nested && status > ThreadStatus::Input {
                return None;
            }
            let request = shell.pending_runtime_request.as_ref().map(|request| request.id.clone());
            Some(Thread {
                id: shell.id.clone(),
                title: shell.title.clone(),
                project: project_title(&shell.project_id).unwrap_or_default(),
                status,
                event: request.or_else(|| shell.latest_run_id.clone()).unwrap_or_default(),
                updated_at: shell.updated_at.clone(),
            })
        })
        .collect();
    // ISO dates sort as text.
    threads.sort_by(|a, b| a.status.min(ThreadStatus::Failed).cmp(&b.status.min(ThreadStatus::Failed)).then_with(|| b.updated_at.cmp(&a.updated_at)));
    threads.truncate(MAX_THREADS);
    threads
}

/// The code alone, from a code or from the pairing link that holds it.
fn pairing_code(text: &str) -> Result<String, String> {
    let text = text.trim();
    let code = text.split_once("token=").map_or(text, |(_, rest)| rest.split('&').next().unwrap_or_default());
    if code.is_empty() || code.len() > 64 || !code.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("This is not a T3 Code pairing code.".to_string());
    }
    Ok(code.to_ascii_uppercase())
}

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    let root = std::env::var_os("T3CODE_HOME").map(PathBuf::from).or_else(|| Some(app.path().home_dir().ok()?.join(".t3")))?;
    Some(root.join("userdata")).filter(|dir| dir.is_dir())
}

/// Address of the running server. Always this PC: only the port is read from T3 Code's file.
fn server(app: &AppHandle) -> Option<String> {
    let text = std::fs::read_to_string(data_dir(app)?.join("server-runtime.json")).ok()?;
    let runtime: Runtime = serde_json::from_str(&text).ok()?;
    Some(format!("http://127.0.0.1:{}", runtime.port))
}

fn client() -> reqwest::Result<reqwest::Client> {
    // The token must not leave this PC, through a proxy or a redirection.
    reqwest::Client::builder().timeout(TIMEOUT).no_proxy().redirect(reqwest::redirect::Policy::none()).build()
}

fn failed(error: reqwest::Error) -> String {
    format!("T3 Code did not answer: {error}")
}

async fn exchange(server: &str, code: &str) -> Result<String, String> {
    let body = format!(
        "grant_type=urn:ietf:params:oauth:grant-type:token-exchange&subject_token={code}\
         &subject_token_type=urn:t3:params:oauth:token-type:environment-bootstrap\
         &requested_token_type=urn:ietf:params:oauth:token-type:access_token\
         &scope=orchestration:read&client_label=Katadacho&client_device_type=desktop"
    );
    let response = client()
        .map_err(failed)?
        .post(format!("{server}/oauth/token"))
        .header("content-type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(failed)?;
    if response.status().is_client_error() {
        return Err("T3 Code refused this code. It works once and not for long: make a new one.".to_string());
    }
    let response = response.error_for_status().map_err(failed)?;
    let bytes = read_up_to(response, MAX_BYTES).await.map_err(failed)?.unwrap_or_default();
    let token: Token = serde_json::from_slice(&bytes).map_err(|_| "T3 Code gave an unknown answer.")?;
    Ok(token.access_token)
}

async fn read_state(server: &str, token: &str) -> Result<T3State, String> {
    let url = format!("{server}/api/orchestration/shell?omitOlderSettled=1");
    let response = match client().map_err(failed)?.get(url).bearer_auth(token).header(PROTOCOL.0, PROTOCOL.1).send().await {
        Ok(response) => response,
        Err(error) if error.is_connect() => return Ok(T3State::Closed),
        Err(error) => return Err(failed(error)),
    };
    if response.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Ok(T3State::Unpaired);
    }
    let response = response.error_for_status().map_err(failed)?;
    let bytes = read_up_to(response, MAX_BYTES).await.map_err(failed)?.ok_or("T3 Code sent too much at once.")?;
    let snapshot: Snapshot = serde_json::from_slice(&bytes)
        .map_err(|_| "This version of T3 Code is not supported yet. Look for an update of Katadacho.")?;
    Ok(T3State::Connected { threads: threads_of(snapshot) })
}

#[tauri::command]
pub async fn t3code_state(app: AppHandle) -> Result<T3State, String> {
    if data_dir(&app).is_none() {
        return Ok(T3State::Absent);
    }
    let Ok(token) = vault::load(VAULT, ACCOUNT) else {
        return Ok(T3State::Unpaired);
    };
    match server(&app) {
        Some(server) => read_state(&server, &token).await,
        None => Ok(T3State::Closed),
    }
}

/// Pairs with T3 Code, from a one-time code made by the user there.
#[tauri::command]
pub async fn connect_t3code(app: AppHandle, code: String) -> Result<(), String> {
    let code = pairing_code(&code)?;
    let server = server(&app).ok_or("T3 Code is closed. Open it first.")?;
    let token = exchange(&server, &code).await?;
    vault::save(VAULT, ACCOUNT, &token)
}

#[tauri::command]
pub fn disconnect_t3code() -> Result<(), String> {
    vault::forget(VAULT, ACCOUNT)
}

/// Brings the window of T3 Code to the front.
#[tauri::command]
pub fn open_t3code(app: AppHandle) -> Result<(), String> {
    app.opener().open_url("t3code://app", None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn shell(fields: serde_json::Value) -> Shell {
        serde_json::from_value(fields).unwrap()
    }

    #[test]
    fn the_status_follows_what_the_agent_needs() {
        use serde_json::json;
        let status = |fields| status_of(&shell(fields));
        assert_eq!(status(json!({ "status": "running" })), ThreadStatus::Working);
        assert_eq!(status(json!({ "status": "completed" })), ThreadStatus::Done);
        assert_eq!(status(json!({ "status": "completed", "latestRunQuiet": true })), ThreadStatus::Idle);
        assert_eq!(status(json!({ "status": "failed", "lastErrorClass": "usage_limit" })), ThreadStatus::Limited);
        let asks = |kind| json!({ "status": "running", "pendingRuntimeRequest": { "id": "r", "kind": kind } });
        assert_eq!(status(asks("user_input")), ThreadStatus::Input);
        assert_eq!(status(asks("command")), ThreadStatus::Approval);
        assert_eq!(status(asks("auth_refresh")), ThreadStatus::Working);
        let leaves = |kind| json!({ "status": "completed", "pendingBackgroundTasks": [{ "kind": kind }] });
        assert_eq!(status(leaves("command")), ThreadStatus::Done);
        assert_eq!(status(leaves("subagent")), ThreadStatus::Working);
    }

    #[test]
    fn a_code_is_found_alone_or_in_its_link() {
        assert_eq!(pairing_code(" abcd2345efgh ").unwrap(), "ABCD2345EFGH");
        assert_eq!(pairing_code("http://127.0.0.1:3773/pair#token=ABCD2345EFGH").unwrap(), "ABCD2345EFGH");
        assert!(pairing_code("").is_err());
        assert!(pairing_code("A&scope=terminal:operate").is_err());
    }

    /// Answers one request, and returns what was received with the address it was sent to.
    async fn serve(status: &'static str, body: &'static str) -> (String, tokio::task::JoinHandle<String>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let served = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut received = vec![0; 8192];
            let mut length = 0;
            loop {
                length += stream.read(&mut received[length..]).await.unwrap();
                let text = String::from_utf8_lossy(&received[..length]).into_owned();
                let Some((head, sent)) = text.split_once("\r\n\r\n") else { continue };
                let expected = head
                    .lines()
                    .find_map(|line| line.to_lowercase().strip_prefix("content-length: ")?.parse::<usize>().ok())
                    .unwrap_or(0);
                if sent.len() >= expected {
                    let answer = format!("HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
                    stream.write_all(answer.as_bytes()).await.unwrap();
                    return text;
                }
            }
        });
        (address, served)
    }

    #[tokio::test]
    async fn only_reading_is_asked_for() {
        let (address, served) = serve("200 OK", r#"{"access_token":"secret","token_type":"Bearer"}"#).await;
        assert_eq!(exchange(&address, "ABCD2345EFGH").await.unwrap(), "secret");
        let request = served.await.unwrap();
        assert!(request.contains("subject_token=ABCD2345EFGH&"));
        assert!(request.contains("&scope=orchestration:read&"));
    }

    #[tokio::test]
    async fn the_threads_are_read_and_sorted() {
        let (address, served) = serve(
            "200 OK",
            r#"{"snapshotSequence":1,"projects":[{"id":"p","title":"Site"}],"threads":[
                {"id":"old","projectId":"p","title":"Old","status":"completed","latestRunId":"1","updatedAt":"2026-01-01"},
                {"id":"new","projectId":"p","title":"New","status":"completed","latestRunId":"2","updatedAt":"2026-01-02"},
                {"id":"ask","projectId":"p","title":"Ask","status":"waiting","updatedAt":"2026-01-01","pendingRuntimeRequest":{"id":"r","kind":"command"}},
                {"id":"sub","projectId":"p","title":"Sub","status":"running","updatedAt":"2026-01-01","lineage":{"relationshipToParent":"subagent"}},
                {"id":"gone","projectId":"p","title":"Gone","status":"running","updatedAt":"2026-01-01","archivedAt":"2026-01-01"}]}"#,
        )
        .await;
        let T3State::Connected { threads } = read_state(&address, "secret").await.unwrap() else { panic!("not connected") };
        assert_eq!(threads.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(), ["ask", "new", "old"]);
        assert_eq!((threads[0].event.as_str(), threads[0].project.as_str()), ("r", "Site"));
        assert!(served.await.unwrap().to_lowercase().contains("authorization: bearer secret"));
    }

    #[tokio::test]
    async fn an_ended_access_asks_to_pair_again() {
        let (address, _served) = serve("401 Unauthorized", "{}").await;
        assert_eq!(read_state(&address, "secret").await.unwrap(), T3State::Unpaired);
    }

    #[tokio::test]
    #[ignore = "needs T3 Code to be open on its usual port"]
    async fn the_real_server_refuses_unknown_secrets() {
        let server = "http://127.0.0.1:3773";
        assert_eq!(read_state(server, "nothing").await.unwrap(), T3State::Unpaired);
        assert!(exchange(server, "AAAAAAAAAAAA").await.unwrap_err().contains("refused"));
    }
}
