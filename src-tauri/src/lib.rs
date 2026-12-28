use serde::Serialize;
use std::process::Command;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, UserAttentionType,
};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInfo {
    app_name: String,
    app_version: String,
    tauri_version: String,
    os: String,
    arch: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
    name: String,
    is_default: bool,
    status: String,
}

#[tauri::command]
fn get_desktop_info(app: tauri::AppHandle) -> DesktopInfo {
    let pkg = app.package_info();
    DesktopInfo {
        app_name: pkg.name.clone(),
        app_version: pkg.version.to_string(),
        tauri_version: tauri::VERSION.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

#[tauri::command]
fn request_window_attention(app: tauri::AppHandle, critical: Option<bool>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let attention = if critical.unwrap_or(false) {
            UserAttentionType::Critical
        } else {
            UserAttentionType::Informational
        };
        window
            .request_user_attention(Some(attention))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn list_system_printers() -> Vec<PrinterInfo> {
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let output = Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Get-Printer | Select-Object Name, Default, PrinterStatus | ConvertTo-Json -Compress",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        if let Ok(out) = output {
            if out.status.success() {
                let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if !raw.is_empty() {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        let items = match val {
                            serde_json::Value::Array(arr) => arr,
                            obj @ serde_json::Value::Object(_) => vec![obj],
                            _ => vec![],
                        };
                        return items
                            .into_iter()
                            .filter_map(|item| {
                                let name = item.get("Name")?.as_str()?.to_string();
                                let is_default = item
                                    .get("Default")
                                    .and_then(|v| v.as_bool())
                                    .unwrap_or(false);
                                let status = item
                                    .get("PrinterStatus")
                                    .map(|v| v.to_string())
                                    .unwrap_or_else(|| "Ready".to_string());
                                Some(PrinterInfo {
                                    name,
                                    is_default,
                                    status,
                                })
                            })
                            .collect();
                    }
                }
            }
        }
        vec![]
    }

    #[cfg(not(target_os = "windows"))]
    {
        let output = Command::new("lpstat").args(["-a"]).output();
        if let Ok(out) = output {
            if out.status.success() {
                let raw = String::from_utf8_lossy(&out.stdout);
                return raw
                    .lines()
                    .filter_map(|line| {
                        let name = line.split_whitespace().next()?.to_string();
                        Some(PrinterInfo {
                            name,
                            is_default: false,
                            status: "Ready".to_string(),
                        })
                    })
                    .collect();
            }
        }
        vec![]
    }
}

fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn close_splashscreen(app: tauri::AppHandle) {
    if let Some(splash) = app.get_webview_window("splashscreen") {
        let _ = splash.close();
    }
    focus_main_window(&app);
}

#[tauri::command]
fn exit_desktop_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn hide_to_tray(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn get_autostart_enabled() -> bool {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(run_key) = hkcu.open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run") {
            return run_key.get_value::<String, _>("RestoCraft").is_ok();
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[tauri::command]
fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
        use winreg::RegKey;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let run_key = hkcu
            .open_subkey_with_flags("Software\\Microsoft\\Windows\\CurrentVersion\\Run", KEY_WRITE)
            .map_err(|e| e.to_string())?;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let cmd = format!("\"{}\"", exe.display());
            run_key
                .set_value("RestoCraft", &cmd)
                .map_err(|e| e.to_string())?;
            Ok(true)
        } else {
            let _ = run_key.delete_value("RestoCraft");
            Ok(false)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Ok(false)
    }
}

#[tauri::command]
fn set_high_performance_mode(enabled: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        const ABOVE_NORMAL_PRIORITY_CLASS: u32 = 0x00008000;
        const NORMAL_PRIORITY_CLASS: u32 = 0x00000020;
        #[link(name = "kernel32")]
        extern "system" {
            fn GetCurrentProcess() -> isize;
            fn SetPriorityClass(h_process: isize, dw_priority_class: u32) -> i32;
        }
        let class = if enabled {
            ABOVE_NORMAL_PRIORITY_CLASS
        } else {
            NORMAL_PRIORITY_CLASS
        };
        unsafe { SetPriorityClass(GetCurrentProcess(), class) != 0 }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        true
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            get_desktop_info,
            request_window_attention,
            list_system_printers,
            close_splashscreen,
            exit_desktop_app,
            hide_to_tray,
            get_autostart_enabled,
            set_autostart_enabled,
            set_high_performance_mode
        ])
        .setup(|app| {
            // Apply safe above-normal CPU priority for smooth POS/KDS UI without starving OS tasks
            let _ = set_high_performance_mode(true);
            let show_item = MenuItem::with_id(app, "show", "Open RestoCraft", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let pos_item = MenuItem::with_id(app, "nav_pos", "POS Terminal", true, None::<&str>)?;
            let kds_item =
                MenuItem::with_id(app, "nav_kds", "Kitchen Display (KDS)", true, None::<&str>)?;
            let orders_item =
                MenuItem::with_id(app, "nav_orders", "Orders Queue", true, None::<&str>)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit RestoCraft", true, None::<&str>)?;

            let tray_menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &sep1,
                    &pos_item,
                    &kds_item,
                    &orders_item,
                    &sep2,
                    &quit_item,
                ],
            )?;

            if let Some(icon) = app.default_window_icon().cloned() {
                TrayIconBuilder::with_id("restocraft-tray")
                    .icon(icon)
                    .tooltip("RestoCraft POS & Management")
                    .menu(&tray_menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "show" => focus_main_window(app),
                        "nav_pos" => {
                            focus_main_window(app);
                            let _ = app.emit("desktop:navigate", "/pos");
                        }
                        "nav_kds" => {
                            focus_main_window(app);
                            let _ = app.emit("desktop:navigate", "/kds");
                        }
                        "nav_orders" => {
                            focus_main_window(app);
                            let _ = app.emit("desktop:navigate", "/orders");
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
                            focus_main_window(tray.app_handle());
                        }
                    })
                    .build(app)?;
            }

            // Safety fallback: reveal main window after 6s even if frontend hasn't signaled yet
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(6));
                close_splashscreen(handle);
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running RestoCraft desktop application");
}
