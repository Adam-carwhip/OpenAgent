export const RUST_CARGO_TOML = `[package]
name = "openagent-native-core"
version = "0.1.0"
edition = "2021"

[dependencies]
axum = "0.7"
tokio = { version = "1", features = ["full"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
tower-http = { version = "0.5", features = ["cors"] }
enigo = "0.2" # Real OS mouse & keyboard control on Windows/macOS/Linux
`;

export const RUST_MAIN_RS = `use axum::{routing::{get, post}, Json, Router};
use serde::{Deserialize, Serialize};
use std::process::Command;
use tower_http::cors::CorsLayer;

#[derive(Deserialize)]
struct ExecuteReq {
    #[serde(rename = "type")]
    kind: String,
    value: String,
}

#[derive(Serialize)]
struct ExecuteRes {
    ok: bool,
    output: String,
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "ok": true,
        "engine": "rust+cpp",
        "platform": std::env::consts::OS
    }))
}

async fn execute(Json(req): Json<ExecuteReq>) -> Json<ExecuteRes> {
    match req.kind.as_str() {
        "open_app" => {
            #[cfg(target_os = "windows")]
            let status = Command::new("cmd").args(["/C", "start", "", &req.value]).status();
            #[cfg(target_os = "macos")]
            let status = Command::new("open").args(["-a", &req.value]).status();
            #[cfg(target_os = "linux")]
            let status = Command::new("sh").args(["-c", &req.value]).status();

            match status {
                Ok(s) if s.success() => Json(ExecuteRes { ok: true, output: format!("Opened {}", req.value) }),
                Ok(_) => Json(ExecuteRes { ok: false, output: format!("Failed to open {}", req.value) }),
                Err(e) => Json(ExecuteRes { ok: false, output: e.to_string() }),
            }
        }
        "run_command" => {
            #[cfg(target_os = "windows")]
            let out = Command::new("cmd").args(["/C", &req.value]).output();
            #[cfg(not(target_os = "windows"))]
            let out = Command::new("sh").args(["-c", &req.value]).output();

            match out {
                Ok(o) => Json(ExecuteRes {
                    ok: o.status.success(),
                    output: format!("{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr)),
                }),
                Err(e) => Json(ExecuteRes { ok: false, output: e.to_string() }),
            }
        }
        _ => Json(ExecuteRes { ok: false, output: format!("Unsupported action: {}", req.kind) }),
    }
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/health", get(health))
        .route("/execute", post(execute))
        .layer(CorsLayer::permissive());

    let addr = "127.0.0.1:4747";
    println!("OpenAgent Rust + C++ native core listening on http://{}", addr);
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
`;

export const CPP_CMAKE_LISTS = `cmake_minimum_required(VERSION 3.16)
project(openagent_native_cpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(openagent_native_cpp native_core.cpp)

if(WIN32)
  target_link_libraries(openagent_native_cpp user32)
endif()
`;

export const CPP_NATIVE_CORE = `#include <iostream>
#include <string>
#include <cstdlib>

#ifdef _WIN32
#include <windows.h>
void moveCursor(int x, int y) {
    SetCursorPos(x, y);
}
void leftClick() {
    mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
    mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);
}
#else
void moveCursor(int x, int y) {
    std::string cmd = "xdotool mousemove " + std::to_string(x) + " " + std::to_string(y);
    std::system(cmd.c_str());
}
void leftClick() {
    std::system("xdotool click 1");
}
#endif

int main(int argc, char** argv) {
    std::cout << "OpenAgent C++20 Native Automation Helper ready." << std::endl;
    if (argc >= 4 && std::string(argv[1]) == "move") {
        moveCursor(std::stoi(argv[2]), std::stoi(argv[3]));
        return 0;
    }
    if (argc >= 2 && std::string(argv[1]) == "click") {
        leftClick();
        return 0;
    }
    std::cout << "Usage: openagent_native_cpp move <x> <y> | click" << std::endl;
    return 0;
}
`;
