use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, RunEvent, WindowEvent,
};

/// 控制 Dock 图标显隐：
/// 关闭窗口后切到 Accessory（Dock 里消失，托盘常驻）；
/// 从托盘/程序坞唤回时切回 Regular（Dock 重新出现）。
#[cfg(target_os = "macos")]
fn set_dock_visible<R: tauri::Runtime>(app: &tauri::AppHandle<R>, visible: bool) {
    use tauri::ActivationPolicy;
    let policy = if visible {
        ActivationPolicy::Regular
    } else {
        ActivationPolicy::Accessory
    };
    let _ = app.set_activation_policy(policy);
}

#[cfg(not(target_os = "macos"))]
fn set_dock_visible<R: tauri::Runtime>(_app: &tauri::AppHandle<R>, _visible: bool) {}

/// 管理所有子进程（sidecar + workbench）
struct Services(Mutex<Vec<Child>>);

/// R1 安全项 5：启动时生成一次性随机内部 token（32 字节 → 64 位 hex）。
/// 只存在于本进程内存与子进程环境变量中，退出随子进程一并销毁；
/// 不写盘、不落日志、不进二进制（替代固定 local-internal-token）。
fn generate_internal_token() -> String {
    use std::io::Read;
    let mut buf = [0u8; 32];
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        if f.read_exact(&mut buf).is_ok() {
            return buf.iter().map(|b| format!("{:02x}", b)).collect();
        }
    }
    panic!("Unable to obtain system randomness")
}

struct SessionToken(String);

#[tauri::command]
fn local_session_token(state: tauri::State<'_, SessionToken>) -> String {
    state.0.clone()
}

fn port_open(addr: &str) -> bool {
    TcpStream::connect(addr).is_ok()
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, Default)]
struct SavedConnection {
    #[serde(default)]
    mode: String,
    #[serde(default, rename = "remoteBase", alias = "base")]
    remote_base: String,
    #[serde(default)]
    token: String,
}

fn connection_config_path() -> PathBuf {
    std::env::var("HOME")
        .map(|home| PathBuf::from(home).join(".slp-workbench").join("connection.json"))
        .unwrap_or_else(|_| std::env::temp_dir().join("slp-connection.json"))
}

fn read_saved_connection() -> Option<SavedConnection> {
    let raw = std::fs::read_to_string(connection_config_path()).ok()?;
    let parsed: SavedConnection = serde_json::from_str(&raw).ok()?;
    if parsed.mode.trim().is_empty() {
        return None;
    }
    Some(parsed)
}

fn remote_connection_configured() -> bool {
    let Some(config) = read_saved_connection() else {
        return false;
    };
    config.mode.trim().eq_ignore_ascii_case("remote")
        && !config.remote_base.trim().is_empty()
        && !config.token.trim().is_empty()
}

#[tauri::command]
fn read_connection_config() -> Option<SavedConnection> {
    read_saved_connection()
}

#[tauri::command]
fn save_connection_config(config: SavedConnection) -> Result<(), String> {
    let path = connection_config_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let payload = serde_json::to_string_pretty(&config).map_err(|error| error.to_string())?;
    use std::io::Write;
    let staging = path.with_extension(format!("{}.tmp", generate_internal_token()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&staging).map_err(|e| e.to_string())?;
    if let Err(error) = file.write_all(payload.as_bytes())
        .and_then(|_| file.sync_all())
        .and_then(|_| std::fs::rename(&staging, &path))
    {
        let _ = std::fs::remove_file(&staging);
        return Err(error.to_string());
    }
    Ok(())
}

/// 探测本机后端状态码，用于区分「可复用的后端」和「占着端口但不兼容的实例」。
/// 只发最小 HTTP/1.1 请求，避免为了一个探针引入 HTTP 依赖。
fn probe_http_status(addr: &str, path: &str) -> Option<u16> {
    use std::io::{BufRead, BufReader, Write};

    let mut stream = TcpStream::connect(addr).ok()?;
    stream.set_read_timeout(Some(Duration::from_millis(800))).ok()?;
    stream.set_write_timeout(Some(Duration::from_millis(800))).ok()?;
    write!(
        stream,
        "GET {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\n\r\n",
        path, addr
    )
    .ok()?;
    let mut line = String::new();
    BufReader::new(stream).read_line(&mut line).ok()?;
    line.split_whitespace().nth(1)?.parse().ok()
}

/// 启动日志目录：与后端数据目录同在 ~/.slp-workbench 下，错误页也指向这里。
fn log_dir() -> PathBuf {
    std::env::var("HOME")
        .map(|home| PathBuf::from(home).join(".slp-workbench").join("logs"))
        .unwrap_or_else(|_| std::env::temp_dir())
}

/// 追加日志，超过 5MB 轮转一次，避免长期使用无上限增长。
fn log_file(name: &str) -> Option<std::fs::File> {
    let dir = log_dir();
    std::fs::create_dir_all(&dir).ok()?;
    let path = dir.join(name);
    if std::fs::metadata(&path)
        .map(|meta| meta.len() > 5 * 1024 * 1024)
        .unwrap_or(false)
    {
        let _ = std::fs::rename(&path, dir.join(format!("{}.1", name)));
    }
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .ok()
}

fn log_stdio(name: &str) -> (Stdio, Stdio) {
    match log_file(name) {
        Some(file) => match file.try_clone() {
            Ok(err) => (Stdio::from(file), Stdio::from(err)),
            Err(_) => (Stdio::null(), Stdio::null()),
        },
        None => (Stdio::null(), Stdio::null()),
    }
}

/// 判断是否为分发版（resource 目录中有打包的二进制）
fn is_bundled(resource_dir: &std::path::Path) -> bool {
    resource_dir.join("binaries/slp-workbench").exists()
}

/// 分发版：从 resource 目录启动 PyInstaller 打包的独立二进制
fn spawn_bundled_services(resource_dir: &std::path::Path, session: &str) -> Result<Vec<Child>, String> {
    let binaries = resource_dir.join("binaries");
    let frontend_dist = resource_dir.join("frontend/dist");
    let internal_token = generate_internal_token();

    // 启动 sidecar
    let sidecar = binaries.join("slp-sidecar");
    if !sidecar.exists() {
        return Err(format!("sidecar binary not found: {:?}", sidecar));
    }
    let (sidecar_out, sidecar_err) = log_stdio("sidecar.log");
    let sidecar_child = Command::new(&sidecar)
        .env("SLP_CAPABILITY_ADAPTER_TOKEN", &internal_token)
        .stdout(sidecar_out)
        .stderr(sidecar_err)
        .spawn()
        .map_err(|e| format!("failed to spawn sidecar: {}", e))?;

    // 注意：不等待 sidecar 就绪。窗口显示与 workbench 启动都不依赖 :8790，
    // 早先串行等待会让冷启动无谓多等最多 10 秒（见 v0.2.3 卡顿反馈）。

    // 启动 workbench
    let workbench = binaries.join("slp-workbench");
    if !workbench.exists() {
        return Err(format!("workbench binary not found: {:?}", workbench));
    }
    let (workbench_out, workbench_err) = log_stdio("workbench.log");
    let workbench_child = Command::new(&workbench)
        .env("SLP_FRONTEND_DIST", &frontend_dist)
        .env("SLP_WORKBENCH_TOKEN", session)
        .env("SLP_WORKBENCH_HOST", "127.0.0.1")
        .env("SLP_CAPABILITY_ADAPTER_TOKEN", &internal_token)
        .env("SLP_CAPABILITY_ADAPTER_URL", "http://127.0.0.1:8790")
        .stdout(workbench_out)
        .stderr(workbench_err)
        .spawn()
        .map_err(|e| format!("failed to spawn workbench: {}", e))?;

    Ok(vec![sidecar_child, workbench_child])
}

/// 开发版：通过 start-services.sh 启动
fn spawn_dev_services(session: &str) -> Result<Vec<Child>, String> {
    let project_root = std::env::var("SLP_PROJECT_ROOT")
        .map(PathBuf::from)
        .or_else(|_| std::env::var("HOME").map(|h| PathBuf::from(h).join("Documents/1-SLP")))
        .map_err(|e| format!("cannot determine project root: {}", e))?;

    let script = project_root.join("apps/workbench/scripts/start-services.sh");
    if !script.exists() {
        return Err(format!("start-services.sh not found at {:?}", script));
    }

    let child = Command::new("bash")
        .arg(&script)
        .env("SLP_WORKBENCH_TOKEN", session)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("failed to spawn start-services.sh: {}", e))?;

    Ok(vec![child])
}

pub fn run() {
    let app = tauri::Builder::default()
        // 单实例守卫必须最先注册：二次双击只唤起已有窗口，不再多起进程/多挂托盘图标
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            local_session_token,
            read_connection_config,
            save_connection_config
        ])
        .manage(Services(Mutex::new(Vec::new())))
        .setup(|app| {
            let app_handle = app.handle().clone();

            // 远程模式：完全跳过本地 sidecar，只把窗口作为 Studio 后端客户端。
            let remote_mode = remote_connection_configured();
            if remote_mode {
                eprintln!("[SLP] Remote mode configured in connection.json; skipping local sidecars");
            }

            // 启动后端服务：已在跑且可访问则复用；占着端口却拒绝访问（另有内部 token）
            // 时不能静默复用，否则前端每个 /api 都会 401，看起来就是「后端起不来」。
            let resource_dir = app.path().resource_dir().unwrap_or_default();
            let mut conflict: Option<String> = None;
            let mut session = String::new();
            let services = if remote_mode {
                Vec::new()
            } else if port_open("127.0.0.1:8780") {
                match probe_http_status("127.0.0.1:8780", "/api/meta") {
                    Some(200) if cfg!(debug_assertions) => {
                        eprintln!("[SLP] Existing backend on :8780, attaching without spawning sidecars");
                        Vec::new()
                    }
                    Some(status) => {
                        eprintln!("[SLP] :8780 answered {} on /api/meta, not attaching", status);
                        conflict = Some(format!(
                            "8780 端口上已有一个 SLP 后端，但它要求不同的内部令牌（HTTP {}）。常见原因是开发预览（start.sh）仍在运行。",
                            status
                        ));
                        Vec::new()
                    }
                    None => {
                        eprintln!("[SLP] :8780 is in use by an unknown process");
                        conflict = Some(
                            "8780 端口被其他程序占用，无法启动本地服务。".to_string(),
                        );
                        Vec::new()
                    }
                }
            } else if is_bundled(&resource_dir) {
                session = generate_internal_token();
                match spawn_bundled_services(&resource_dir, &session) {
                    Ok(children) => children,
                    Err(e) => {
                        eprintln!("[SLP] Bundled services failed: {}", e);
                        conflict = Some("内置服务启动失败，请检查安装包和服务日志。".to_string());
                        vec![]
                    }
                }
            } else if !cfg!(debug_assertions) {
                conflict = Some("安装包缺少内置服务，请重新安装完整版本。".to_string());
                vec![]
            } else {
                session = generate_internal_token();
                match spawn_dev_services(&session) {
                    Ok(children) => children,
                    Err(e) => {
                        eprintln!("[SLP] Failed to start services: {}", e);
                        vec![]
                    }
                }
            };
            app.manage(SessionToken(session));
            *app.state::<Services>().0.lock().unwrap() = services;

            // 独立线程同步后端就绪：
            // · 窗口立即显示 + 内联"启动中"占位页（消除"点开像没反应"）
            // · 端口就绪后 reload 进入真实界面；120s 未就绪显示可读错误页
            std::thread::spawn(move || {
                let Some(window) = app_handle.get_webview_window("main") else {
                    return;
                };
                let _ = window.show();

                if remote_mode {
                    let _ = window.set_focus();
                    return;
                }

                if let Some(reason) = conflict {
                    let page = format!(
                        r#"<!doctype html><html><head><meta charset="utf-8"><style>html,body{{height:100%;margin:0;background:#f6f5f1;color:#333;font-family:-apple-system,'PingFang SC',Helvetica,sans-serif;display:flex;align-items:center;justify-content:center}}main{{text-align:center;max-width:560px;padding:0 24px}}h3{{font-size:17px;margin:0 0 10px}}p{{font-size:14px;line-height:1.7;margin:6px 0}}small{{display:block;color:#777;font-size:12px;line-height:1.7;margin-top:12px}}</style></head><body><main><h3>本机服务不可用</h3><p>{}</p><p>请确认端口未被其他进程占用，检查安装包后重新启动。</p><small>排查日志：~/.slp-workbench/logs/</small></main></body></html>"#,
                        reason
                    );
                    if let Ok(lit) = serde_json::to_string(&page) {
                        let _ = window.eval(&format!(
                            "document.open();document.write({});document.close();",
                            lit
                        ));
                    }
                    return;
                }

                std::thread::sleep(Duration::from_millis(600));
                let placeholder = r#"<!doctype html><html><head><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:#FFFFFF;color:#0F172A;font-family:-apple-system,'PingFang SC',Helvetica,sans-serif;display:flex;align-items:center;justify-content:center}main{text-align:center}h2{font-size:18px;font-weight:600;margin:0}em{display:block;font-size:13px;color:#64748B;margin-top:10px;font-style:normal}</style></head><body><main><h2>SLP</h2><em>正在启动本地服务，请稍候…</em></main></body></html>"#;
                if !port_open("127.0.0.1:8780") {
                    if let Ok(lit) = serde_json::to_string(placeholder) {
                        let _ = window.eval(&format!(
                            "document.open();document.write({});document.close();",
                            lit
                        ));
                    }
                }
                let deadline = std::time::Instant::now() + Duration::from_secs(120);
                while std::time::Instant::now() < deadline {
                    if port_open("127.0.0.1:8780") {
                        std::thread::sleep(Duration::from_millis(350));
                        let _ = window.eval("location.reload()");
                        let _ = window.set_focus();
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(200));
                }
                eprintln!("[SLP] Backend not ready after 120s");
                let error_page = r#"<!doctype html><html><head><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:#f6f5f1;color:#333;font-family:-apple-system,'PingFang SC',Helvetica,sans-serif;display:flex;align-items:center;justify-content:center}main{text-align:center;max-width:560px;padding:0 24px}h3{font-size:17px;margin:0 0 10px}p{font-size:14px;line-height:1.7;margin:6px 0}small{display:block;color:#777;font-size:12px;line-height:1.7;margin-top:12px}</style></head><body><main><h3>本地服务启动失败</h3><p>请完全退出（Cmd+Q）后重新打开 SLP。</p><small>若反复失败，查看 ~/.slp-workbench/logs/workbench.log 与 sidecar.log，并把日志反馈给维护者。</small></main></body></html>"#;
                if let Ok(lit) = serde_json::to_string(error_page) {
                    let _ = window.eval(&format!(
                        "document.open();document.write({});document.close();",
                        lit
                    ));
                }
            });

            // 系统托盘
            let show_item = MenuItem::with_id(app, "show", "显示窗口", true, None::<String>)?;
            let check_update_item = MenuItem::with_id(app, "check-update", "检查更新", true, None::<String>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 SLP", true, None::<String>)?;
            let menu = Menu::with_items(app, &[&show_item, &check_update_item, &quit_item])?;

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .icon_as_template(false)
                .tooltip("SLP")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => {
                        set_dock_visible(app, true);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "check-update" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("slp-check-update", ());
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            if w.is_visible().unwrap_or(false) {
                                let _ = w.hide();
                                set_dock_visible(app, false);
                            } else {
                                set_dock_visible(app, true);
                                let _ = w.show();
                                let _ = w.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // 关闭窗口 = 收进菜单栏，而不是退出应用
                api.prevent_close();
                let _ = window.hide();
                set_dock_visible(window.app_handle(), false);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        // macOS：应用无窗口时点击程序坞图标 → 唤回主窗口
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = event {
            set_dock_visible(app_handle, true);
            if let Some(w) = app_handle.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }

        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<Services>() {
                for mut child in state.0.lock().unwrap().drain(..) {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        }
    });
}
