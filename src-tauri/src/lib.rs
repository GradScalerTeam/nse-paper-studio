use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{Manager, RunEvent};

/// Where the page should send `/api` requests in a built app.
#[derive(Clone, Serialize)]
struct BridgeInfo {
    port: u16,
    token: String,
}

/// The bridge this app started, if any. `None` in `tauri dev`, where
/// `pnpm dev` runs the bridge and the Vite proxy attaches the token.
struct Bridge {
    info: Option<BridgeInfo>,
    child: Mutex<Option<Child>>,
}

/// Returns the bridge address once it accepts connections, or `None` in dev.
#[tauri::command]
async fn bridge_info(app: tauri::AppHandle) -> Result<Option<BridgeInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || wait_for_bridge(&app))
        .await
        .map_err(|e| e.to_string())?
}

fn wait_for_bridge(app: &tauri::AppHandle) -> Result<Option<BridgeInfo>, String> {
    let state = app.state::<Bridge>();
    let Some(info) = state.info.clone() else {
        return Ok(None);
    };
    let deadline = Instant::now() + Duration::from_secs(15);
    while Instant::now() < deadline {
        if TcpStream::connect(("127.0.0.1", info.port)).is_ok() {
            return Ok(Some(info));
        }
        if let Some(child) = state.child.lock().unwrap().as_mut() {
            if let Ok(Some(status)) = child.try_wait() {
                return Err(format!(
                    "The local bridge stopped ({status}). Check that Node.js 20+ is installed."
                ));
            }
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("The local bridge did not start. Check that Node.js 20+ is installed.".into())
}

fn random_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("OS random number generator unavailable");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn free_port() -> std::io::Result<u16> {
    Ok(TcpListener::bind(("127.0.0.1", 0))?.local_addr()?.port())
}

/// Windows resource paths can carry a `\\?\` prefix that Node does not accept.
fn plain_path(p: PathBuf) -> PathBuf {
    match p.to_str().and_then(|s| s.strip_prefix(r"\\?\")) {
        Some(rest) => PathBuf::from(rest),
        None => p,
    }
}

/// Apps opened from Finder get a minimal PATH without Homebrew, nvm or
/// ~/.local/bin, so `node` and `agy` would not be found. Ask the user's login
/// shell for the PATH their terminal uses.
#[cfg(target_os = "macos")]
fn user_path() -> Option<String> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let out = Command::new(shell)
        .args(["-ilc", "printf '__ZUBI_PATH__%s__ZUBI_PATH__' \"$PATH\""])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let path = text.split("__ZUBI_PATH__").nth(1)?.to_string();
    let home = std::env::var("HOME").unwrap_or_default();
    Some(format!("{path}:{home}/.local/bin:/opt/homebrew/bin:/usr/local/bin"))
}

#[cfg(not(target_os = "macos"))]
fn user_path() -> Option<String> {
    None
}

fn spawn_bridge(server: &Path, data_dir: &Path, info: &BridgeInfo) -> std::io::Result<Child> {
    std::fs::create_dir_all(data_dir)?;
    let mut cmd = Command::new("node");
    cmd.arg(server.join("index.mjs"))
        .current_dir(server)
        .env("BRIDGE_PORT", info.port.to_string())
        .env("ZUBI_BRIDGE_TOKEN", &info.token)
        .env("ZUBI_DATA_DIR", data_dir)
        .stdin(Stdio::null());
    if let Some(path) = user_path() {
        cmd.env("PATH", path);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
}

fn stop_bridge(app: &tauri::AppHandle) {
    if let Some(mut child) = app.state::<Bridge>().child.lock().unwrap().take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.manage(Bridge { info: None, child: Mutex::new(None) });
                return Ok(());
            }
            let info = BridgeInfo { port: free_port()?, token: random_token() };
            let server = plain_path(app.path().resource_dir()?.join("server"));
            let data_dir = plain_path(app.path().app_data_dir()?);
            let child = match spawn_bridge(&server, &data_dir, &info) {
                Ok(child) => Some(child),
                Err(err) => {
                    eprintln!("Failed to start the local bridge: {err}");
                    None
                }
            };
            app.manage(Bridge { info: Some(info), child: Mutex::new(child) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![bridge_info])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_bridge(app);
            }
        });
}
