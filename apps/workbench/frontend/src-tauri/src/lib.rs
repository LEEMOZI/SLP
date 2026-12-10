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
    // 兜底（/dev/urandom 不可用时的理论分支）：时间+pid 的 FNV-1a 混合
    let mut state: u64 = 0xcbf29ce484222325;
    let mut mix = |v: u64| {
        for shift in [0u32, 16, 32, 48] {
            state ^= (v >> shift) & 0xff;
            state = state.wrapping_mul(0x100000001b3);
        }
    };
    for round in 0..8u64 {
        mix(std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0)
            ^ (round << 32)
            ^ (std::process::id() as u64));
    }
    format!("{:032x}", state) + &format!("{:032x}", state.wrapping_mul(0x100000001b3))
}

fn port_open(addr: &str) -> bool {
    TcpStream::connect(addr).is_ok()
}

/// 判断是否为分发版（resource 目录中有打包的二进制）
fn is_bundled(resource_dir: &std::path::Path) -> bool {
    resource_dir.join("binaries/slp-workbench").exists()
}

/// 分发版：从 resource 目录启动 PyInstaller 打包的独立二进制
fn spawn_bundled_services(resource_dir: &std::path::Path) -> Result<Vec<Child>, String> {
    let binaries = resource_dir.join("binaries");
    let frontend_dist = resource_dir.join("frontend/dist");
    let internal_token = generate_internal_token();

    // 启动 sidecar
    let sidecar = binaries.join("slp-sidecar");
    if !sidecar.exists() {
        return Err(format!("sidecar binary not found: {:?}", sidecar));
    }
    let sidecar_child = Command::new(&sidecar)
        .env("SLP_CAPABILITY_ADAPTER_TOKEN", &internal_token)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("failed to spawn sidecar: {}", e))?;

    // 注意：不等待 sidecar 就绪。窗口显示与 workbench 启动都不依赖 :8790，
    // 早先串行等待会让冷启动无谓多等最多 10 秒（见 v0.2.3 卡顿反馈）。

    // 启动 workbench
    let workbench = binaries.join("slp-workbench");
    if !workbench.exists() {
        return Err(format!("workbench binary not found: {:?}", workbench));
    }
    let workbench_child = Command::new(&workbench)
        .env("SLP_FRONTEND_DIST", &frontend_dist)
        .env("SLP_CAPABILITY_ADAPTER_TOKEN", &internal_token)
        .env("SLP_CAPABILITY_ADAPTER_URL", "http://127.0.0.1:8790")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("failed to spawn workbench: {}", e))?;

    Ok(vec![sidecar_child, workbench_child])
}

/// 开发版：通过 start-services.sh 启动
fn spawn_dev_services() -> Result<Vec<Child>, String> {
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
        .manage(Services(Mutex::new(Vec::new())))
        .setup(|app| {
            let app_handle = app.handle().clone();

            // 启动后端服务：已有实例在跑（:8780 可连）则直接复用，不再拉起重复 sidecar
            let resource_dir = app.path().resource_dir().unwrap_or_default();
            let services = if port_open("127.0.0.1:8780") {
                eprintln!("[SLP] Existing backend on :8780, attaching without spawning sidecars");
                Vec::new()
            } else if is_bundled(&resource_dir) {
                match spawn_bundled_services(&resource_dir) {
                    Ok(children) => children,
                    Err(e) => {
                        eprintln!("[SLP] Bundled services failed: {}, falling back to dev mode", e);
                        spawn_dev_services().unwrap_or_default()
                    }
                }
            } else {
                match spawn_dev_services() {
                    Ok(children) => children,
                    Err(e) => {
                        eprintln!("[SLP] Failed to start services: {}", e);
                        vec![]
                    }
                }
            };
            *app.state::<Services>().0.lock().unwrap() = services;

            // 独立线程同步后端就绪：
            // · 窗口立即显示 + 内联"启动中"占位页（消除"点开像没反应"）
            // · 端口就绪后 reload 进入真实界面；120s 未就绪显示可读错误页
            std::thread::spawn(move || {
                let Some(window) = app_handle.get_webview_window("main") else {
                    return;
                };
                let _ = window.show();
                std::thread::sleep(Duration::from_millis(600));
                let placeholder = r#"<!doctype html><html><head><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:#FFFFFF;color:#0F172A;font-family:-apple-system,'PingFang SC',Helvetica,sans-serif;display:flex;align-items:center;justify-content:center}main{text-align:center}h2{font-size:18px;font-weight:600;margin:0}em{display:block;font-size:13px;color:#64748B;margin-top:10px;font-style:normal}</style></head><body><main><h2>SLP 法律工作台</h2><em>正在启动本地服务，请稍候…</em></main></body></html>"#;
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
                let error_page = r#"<!doctype html><html><head><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:#f6f5f1;color:#333;font-family:-apple-system,'PingFang SC',Helvetica,sans-serif;display:flex;align-items:center;justify-content:center}main{text-align:center;max-width:520px}small{color:#777}</style></head><body><main><h3>本地服务启动失败</h3><p>请完全退出（Cmd+Q）后重新打开 SLP 法律工作台。</p><small>若反复失败，查看 ~/.slp-workbench/logs/ 下日志，并把问题反馈给维护者。</small></main></body></html>"#;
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
            let quit_item = MenuItem::with_id(app, "quit", "退出 SLP 法律工作台", true, None::<String>)?;
            let menu = Menu::with_items(app, &[&show_item, &check_update_item, &quit_item])?;

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .icon_as_template(false)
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
