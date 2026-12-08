use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug)]
pub struct BackendInfo {
    pub app: String,
    pub version: String,
    pub port: u16,
    pub url: String,
}

pub fn spawn_embedded_backend(app: &str, version: &str, preferred_port: u16) -> BackendInfo {
    let listener = TcpListener::bind(("127.0.0.1", preferred_port))
        .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
        .expect("failed to bind embedded local backend on 127.0.0.1");

    let port = listener
        .local_addr()
        .expect("failed to read local backend address")
        .port();
    let url = format!("http://127.0.0.1:{port}");

    let info = BackendInfo {
        app: app.to_string(),
        version: version.to_string(),
        port,
        url,
    };

    let projects: Arc<Mutex<Vec<serde_json::Value>>> = Arc::new(Mutex::new(vec![
        serde_json::json!({
            "id": "chronotrace-default",
            "name": "ChronoTrace Local Session",
            "storage": "embedded-local"
        }),
    ]));

    let thread_info = info.clone();
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let info_ref = thread_info.clone();
            let projects_ref = Arc::clone(&projects);
            thread::spawn(move || {
                handle_connection(stream, &info_ref, &projects_ref);
            });
        }
    });

    info
}

fn handle_connection(
    mut stream: TcpStream,
    info: &BackendInfo,
    projects: &Arc<Mutex<Vec<serde_json::Value>>>,
) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));

    let mut buffer = [0u8; 16384];
    let bytes_read = match stream.read(&mut buffer) {
        Ok(0) | Err(_) => return,
        Ok(n) => n,
    };

    let request = String::from_utf8_lossy(&buffer[..bytes_read]);
    let first_line = request.lines().next().unwrap_or("");
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let raw_path = parts.next().unwrap_or("/");
    let path = raw_path.split('?').next().unwrap_or("/");

    if method == "OPTIONS" {
        write_response(&mut stream, "204 No Content", "");
        return;
    }

    let body_str = request
        .split_once("\r\n\r\n")
        .map(|(_, b)| b.trim())
        .unwrap_or("");

    let (status, payload) = match (method, path) {
        ("GET", "/api/health") => (
            "200 OK",
            serde_json::json!({
                "status": "ok",
                "app": info.app,
                "version": info.version,
                "engine": "embedded-rust-http",
                "port": info.port,
                "offline_capable": true
            }),
        ),
        ("GET", "/api/projects") => {
            let items = projects.lock().map(|g| g.clone()).unwrap_or_default();
            (
                "200 OK",
                serde_json::json!({
                    "status": "ok",
                    "app": info.app,
                    "storage": "local",
                    "projects": items
                }),
            )
        }
        ("POST", "/api/projects") => {
            let item = serde_json::from_str::<serde_json::Value>(body_str).unwrap_or_else(|_| {
                serde_json::json!({
                    "id": format!("trace-{}", now_epoch_secs()),
                    "name": "Untitled Trace Session"
                })
            });
            let count = if let Ok(mut guard) = projects.lock() {
                guard.push(item.clone());
                guard.len()
            } else {
                0
            };
            (
                "201 Created",
                serde_json::json!({
                    "status": "ok",
                    "saved": item,
                    "count": count
                }),
            )
        }
        ("GET", "/api/export") | ("POST", "/api/export") => {
            let items = projects.lock().map(|g| g.clone()).unwrap_or_default();
            (
                "200 OK",
                serde_json::json!({
                    "status": "ok",
                    "app": info.app,
                    "version": info.version,
                    "format": "json",
                    "exported_at_epoch": now_epoch_secs(),
                    "projects": items
                }),
            )
        }
        _ => (
            "404 Not Found",
            serde_json::json!({
                "status": "error",
                "error": "not_found",
                "path": path
            }),
        ),
    };

    let json_body = serde_json::to_string(&payload).unwrap_or_else(|_| "{}".to_string());
    write_response(&mut stream, status, &json_body);
}

fn write_response(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type\r\n\
         Connection: close\r\n\
         \r\n\
         {body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
