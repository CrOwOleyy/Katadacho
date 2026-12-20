//! Chat with Claude through the Claude Code CLI the user already has, with their own account. Claude gets no
//! tools here: it can only answer, never read files or run commands.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};

use crate::state::AppPaths;

const PROMPT: &str = "You are answering in a small desktop panel. Keep answers short. You have no tools here.";

/// The answer in progress, kept to be able to stop it.
#[derive(Default)]
pub struct Chat(Mutex<Option<Child>>);

impl Chat {
    fn take(&self) -> Option<Child> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    /// Only if it is still this process, and not the one of a newer message.
    fn take_process(&self, id: u32) -> Option<Child> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take_if(|child| child.id() == id)
    }
}

/// What one line of the CLI means for the chat.
#[derive(Debug, PartialEq)]
enum Line {
    Text(String),
    /// The id continues the conversation with the next message.
    Finished(String),
    Failed(String),
}

fn parse_line(line: &str) -> Option<Line> {
    let value: Value = serde_json::from_str(line).ok()?;
    let text = |pointer: &str| value.pointer(pointer).and_then(Value::as_str).map(String::from);
    match value["type"].as_str()? {
        "stream_event" if value["event"]["delta"]["type"] == "text_delta" => text("/event/delta/text").map(Line::Text),
        "result" if value["is_error"] == true => {
            Some(Line::Failed(text("/result").unwrap_or_else(|| "Claude could not answer.".to_string())))
        }
        "result" => text("/session_id").map(Line::Finished),
        _ => None,
    }
}

/// Session ids are UUIDs. Anything else could be read as an option by the CLI.
fn is_session_id(id: &str) -> bool {
    id.len() == 36 && id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') && !id.starts_with('-')
}

fn command(program: &Path, dir: &Path, session: Option<&str>) -> Command {
    let mut command = Command::new(program);
    command
        .args(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"])
        .args(["--tools", "", "--safe-mode", "--strict-mcp-config", "--append-system-prompt", PROMPT])
        // An empty folder, so that no project instructions are loaded.
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(session) = session {
        command.args(["--resume", session]);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Starts the CLI from the PATH, or from where its installer puts it.
fn spawn(app: &AppHandle, dir: &Path, session: Option<&str>) -> Result<Child, String> {
    let mut programs = vec!["claude".into()];
    if cfg!(windows) {
        programs.push("claude.cmd".into());
    }
    if let Ok(home) = app.path().home_dir() {
        programs.push(home.join(".local/bin").join(if cfg!(windows) { "claude.exe" } else { "claude" }));
    }
    for program in &programs {
        match command(program, dir, session).spawn() {
            Ok(child) => return Ok(child),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("Claude could not start: {error}")),
        }
    }
    Err("Claude Code is not installed on this PC. Install it from claude.com/claude-code, then sign in.".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    /// To pass with the next message. `None` when the answer was stopped.
    session_id: Option<String>,
}

fn ask(app: &AppHandle, message: &str, session: Option<&str>, on_text: &Channel<String>) -> Result<Answer, String> {
    let dir = app.state::<AppPaths>().data_dir.join("chat");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    let chat = app.state::<Chat>();
    let mut child = spawn(app, &dir, session)?;
    let process = child.id();
    let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
    // One answer at a time: a new message replaces the one still being answered.
    if let Some(mut previous) = chat.0.lock().unwrap_or_else(|e| e.into_inner()).replace(child) {
        let _ = previous.kill();
        let _ = previous.wait();
    }

    if let Some(mut stdin) = stdin {
        // A CLI that stopped early closes its input: its own message says why.
        let _ = stdin.write_all(message.as_bytes());
    }
    let errors = std::thread::spawn(move || {
        let mut text = String::new();
        if let Some(mut stderr) = stderr {
            let _ = stderr.read_to_string(&mut text);
        }
        text
    });

    let mut outcome = None;
    for line in stdout.map(BufReader::new).into_iter().flat_map(BufRead::lines).map_while(Result::ok) {
        match parse_line(&line) {
            Some(Line::Text(text)) => {
                let _ = on_text.send(text);
            }
            Some(Line::Finished(id)) => outcome = Some(Ok(Answer { session_id: Some(id) })),
            Some(Line::Failed(error)) => outcome = Some(Err(error)),
            None => {}
        }
    }
    let errors = errors.join().unwrap_or_default();

    match outcome {
        Some(outcome) => {
            if let Some(mut child) = chat.take_process(process) {
                let _ = child.wait();
            }
            outcome
        }
        // Stopped by the user, or replaced: the process was taken away.
        None if chat.take_process(process).is_none() => Ok(Answer { session_id: None }),
        None => Err(errors.lines().next().unwrap_or("Claude stopped without an answer.").to_string()),
    }
}

/// Sends a message. The answer arrives piece by piece through `on_text`.
#[tauri::command]
pub async fn ask_claude(
    app: AppHandle,
    message: String,
    session_id: Option<String>,
    on_text: Channel<String>,
) -> Result<Answer, String> {
    if session_id.as_deref().is_some_and(|id| !is_session_id(id)) {
        return Err("Unknown conversation.".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || ask(&app, &message, session_id.as_deref(), &on_text))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn stop_claude(chat: tauri::State<'_, Chat>) {
    if let Some(mut child) = chat.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_stream_is_read_line_by_line() {
        let delta = r#"{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi"}}}"#;
        assert_eq!(parse_line(delta), Some(Line::Text("Hi".into())));
        let thinking = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"..."}}}"#;
        assert_eq!(parse_line(thinking), None);
        // The full message repeats what was streamed.
        assert_eq!(parse_line(r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Hi"}]}}"#), None);
        let done = r#"{"type":"result","subtype":"success","is_error":false,"result":"Hi","session_id":"abc"}"#;
        assert_eq!(parse_line(done), Some(Line::Finished("abc".into())));
        let failed = r#"{"type":"result","subtype":"success","is_error":true,"result":"Please sign in","session_id":"abc"}"#;
        assert_eq!(parse_line(failed), Some(Line::Failed("Please sign in".into())));
        assert_eq!(parse_line("not json"), None);
    }

    #[test]
    fn only_session_ids_reach_the_command_line() {
        assert!(is_session_id("30b42542-22cb-497f-a33b-5e207f039bf0"));
        assert!(!is_session_id("--dangerously-skip-permissions-00000"));
        assert!(!is_session_id(""));
    }
}
