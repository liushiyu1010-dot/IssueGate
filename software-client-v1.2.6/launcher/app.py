"""Small Windows desktop launcher; the website itself needs no shell window."""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import messagebox, ttk
import webbrowser

def _resolve_project_root() -> Path:
    """Resolve the release root for source and PyInstaller execution."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


PROJECT_ROOT = _resolve_project_root()
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from launcher import key_store
from launcher.service_manager import SiteSession, start_site, stop_owned_site


KEY_LOG_ROOT = Path(os.getenv("LOCALAPPDATA", Path.home() / "AppData" / "Local")) / "IssueGate"
DIAGNOSTIC_LOG = KEY_LOG_ROOT / "launcher.log"
BACKEND_LOG = KEY_LOG_ROOT / "backend.log"


def _published_runtime_dir(project_root: Path) -> Path:
    return project_root / "runtime" / "python"


def select_python_executable(
    *,
    project_root: Path,
    prefer_window: bool = False,
    allow_development: bool = True,
) -> Path:
    """Select the packaged runtime, or the source checkout's virtualenv.

    A published runtime directory is authoritative: an incomplete package is
    reported to the user instead of silently falling back to PATH or another
    system Python installation.
    """
    published_dir = _published_runtime_dir(project_root)
    if published_dir.is_dir():
        names = ("pythonw.exe", "python.exe") if prefer_window else ("python.exe", "pythonw.exe")
        for name in names:
            candidate = published_dir / name
            if candidate.is_file():
                return candidate
        raise RuntimeError(
            "发布包缺少运行时 Python（runtime\\python\\python.exe）。"
            f"请重新解压完整安装包；诊断日志：{DIAGNOSTIC_LOG}"
        )

    if allow_development:
        candidate = project_root / ".venv" / "Scripts" / "python.exe"
        if candidate.is_file():
            return candidate

    raise RuntimeError(
        "找不到 IssueGate 运行时。请使用完整发布包，或在开发目录先创建 .venv。"
        f"诊断日志：{DIAGNOSTIC_LOG}"
    )


def _record_setup_output(text: str) -> None:
    if not text:
        return
    KEY_LOG_ROOT.mkdir(parents=True, exist_ok=True)
    with DIAGNOSTIC_LOG.open("a", encoding="utf-8") as log:
        log.write(text[-12000:] + "\n")


def _runtime_has_app(python_exe: Path) -> bool:
    check = subprocess.run(
        [str(python_exe), "-c", "import importlib.util,sys; sys.exit(any(importlib.util.find_spec(name) is None for name in ('fastapi','uvicorn','sentence_transformers')))"],
        cwd=PROJECT_ROOT,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=12,
        check=False,
    )
    return check.returncode == 0


def prepare_runtime(report) -> Path:
    """Prepare the packaged runtime, or the source checkout's virtualenv."""
    if sys.version_info < (3, 10):
        raise RuntimeError(
            "IssueGate 需要 Python 3.10 或更新版本。"
            f"请使用完整发布包；诊断日志：{DIAGNOSTIC_LOG}"
        )

    published = _published_runtime_dir(PROJECT_ROOT).is_dir()
    if published:
        python_exe = select_python_executable(
            project_root=PROJECT_ROOT,
            prefer_window=False,
            allow_development=False,
        )
    else:
        python_exe = PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"
        if python_exe.is_file():
            python_exe = select_python_executable(
                project_root=PROJECT_ROOT,
                prefer_window=False,
                allow_development=True,
            )

    if python_exe.is_file():
        try:
            if _runtime_has_app(python_exe):
                return python_exe
        except (OSError, subprocess.SubprocessError):
            pass

    if not published and not python_exe.is_file():
        report("首次使用：正在自动准备运行环境…")
        try:
            created = subprocess.run(
                [sys.executable, "-m", "venv", str(PROJECT_ROOT / ".venv")],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=180,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            _record_setup_output(str(exc))
            raise RuntimeError(
                "无法创建 IssueGate 本地运行环境。请检查 Python 安装后再次双击启动文件。"
                f"诊断日志：{DIAGNOSTIC_LOG}"
            ) from exc
        _record_setup_output(created.stdout + created.stderr)
        if created.returncode != 0:
            raise RuntimeError(
                "自动准备环境失败。请检查 Python 安装后重试。"
                f"诊断日志：{DIAGNOSTIC_LOG}"
            )

    try:
        runtime_ready = _runtime_has_app(python_exe)
    except (OSError, subprocess.SubprocessError):
        runtime_ready = False
    if not runtime_ready:
        report("正在准备 IssueGate 组件，首次运行可能需要几分钟…")
        try:
            installed = subprocess.run(
                [str(python_exe), "-m", "pip", "install", "--disable-pip-version-check", "-e", ".[hybrid]"],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=1800,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            _record_setup_output(str(exc))
            raise RuntimeError(
                "IssueGate 组件下载超时或未能运行。请检查网络连接后再次双击启动文件。"
                f"诊断日志：{DIAGNOSTIC_LOG}"
            ) from exc
        _record_setup_output(installed.stdout + installed.stderr)
        try:
            runtime_ready = installed.returncode == 0 and _runtime_has_app(python_exe)
        except (OSError, subprocess.SubprocessError):
            runtime_ready = False
        if not runtime_ready:
            raise RuntimeError(
                "IssueGate 组件安装失败。请检查网络连接后再次双击启动文件。"
                f"诊断日志：{DIAGNOSTIC_LOG}"
            )
    return python_exe


class IssueGateLauncher:
    def __init__(self) -> None:
        self.window = tk.Tk()
        self.window.title("IssueGate 启动器")
        self.window.geometry("480x590")
        self.window.minsize(400, 360)
        self.window.configure(bg="#11141c")
        self.window.protocol("WM_DELETE_WINDOW", self._close)
        self.session: SiteSession | None = None
        self._pending_session: SiteSession | None = None
        self._lifecycle_lock = threading.Lock()
        self._closing = False
        self.busy = False
        self.saved_key = key_store.load_key()
        self.remember_checkbox: ttk.Checkbutton | None = None

        self._build_ui()
        # A first launch must leave time for the user to enter the DeepSeek
        # key before the service is created.  Once a key has been saved, keep
        # the one-double-click startup behavior for subsequent launches.
        if self.saved_key:
            self.window.after(350, self._auto_start)
        else:
            key_entry = getattr(self, "key_entry", None)
            if key_entry is not None:
                key_entry.focus_set()

    def _auto_start(self) -> None:
        if self.busy or self.session or not self.saved_key:
            return
        self._start(replay=False)

    def _build_ui(self) -> None:
        style = ttk.Style(self.window)
        style.theme_use("clam")
        style.configure("TFrame", background="#11141c")
        style.configure("Panel.TFrame", background="#1a1f2b")
        style.configure("TLabel", background="#11141c", foreground="#e8ebf4", font=("Segoe UI", 10))
        style.configure("Panel.TLabel", background="#1a1f2b", foreground="#dce1ed", font=("Segoe UI", 10))
        style.configure("PanelMuted.TLabel", background="#1a1f2b", foreground="#9ba5b6", font=("Segoe UI", 9))
        style.configure("Muted.TLabel", background="#11141c", foreground="#9ba5b6", font=("Segoe UI", 9))
        style.configure("Title.TLabel", background="#11141c", foreground="#f4f5fb", font=("Segoe UI Semibold", 23))
        style.configure("Section.TLabel", background="#11141c", foreground="#9ea8fb", font=("Segoe UI Semibold", 9))
        style.configure("TCheckbutton", background="#1a1f2b", foreground="#c8d0df", font=("Segoe UI", 9))
        style.map("TCheckbutton", background=[("active", "#1a1f2b")], foreground=[("active", "#edf0fa")])
        style.configure("Primary.TButton", background="#b9bcff", foreground="#151724", padding=(14, 10), font=("Segoe UI Semibold", 10))
        style.map("Primary.TButton", background=[("active", "#d1d1ff"), ("disabled", "#55586d")])
        style.configure("Secondary.TButton", background="#292f3d", foreground="#e2e6f1", padding=(11, 8), font=("Segoe UI", 9))
        style.map("Secondary.TButton", background=[("active", "#353d50"), ("disabled", "#202430")])
        style.configure(
            "Dark.Vertical.TScrollbar",
            background="#30374a",
            troughcolor="#11141c",
            bordercolor="#11141c",
            arrowcolor="#9ba5b6",
            relief="flat",
            width=10,
        )
        style.map("Dark.Vertical.TScrollbar", background=[("active", "#48516c")])

        viewport = ttk.Frame(self.window, style="TFrame")
        viewport.pack(fill="both", expand=True)
        self.scroll_canvas = tk.Canvas(
            viewport,
            background="#11141c",
            highlightthickness=0,
            borderwidth=0,
            yscrollincrement=24,
        )
        self.scroll_canvas.pack(side="left", fill="both", expand=True)
        self.scrollbar = ttk.Scrollbar(
            viewport,
            orient="vertical",
            command=self.scroll_canvas.yview,
            style="Dark.Vertical.TScrollbar",
        )
        self.scrollbar.pack(side="right", fill="y")
        self.scroll_canvas.configure(yscrollcommand=self.scrollbar.set)

        self.content_frame = ttk.Frame(self.scroll_canvas, style="TFrame", padding=(20, 18, 20, 18))
        self._content_window = self.scroll_canvas.create_window((0, 0), window=self.content_frame, anchor="nw")
        self.content_frame.bind("<Configure>", self._update_scroll_region)
        self.scroll_canvas.bind("<Configure>", self._resize_scroll_content)
        self._wheel_bindtag = f"IssueGateScroll{id(self)}"
        self._wheel_remainder = 0
        self.window.bind_class(self._wheel_bindtag, "<MouseWheel>", self._on_mousewheel)
        self.window.bind_class(self._wheel_bindtag, "<Button-4>", self._on_mousewheel)
        self.window.bind_class(self._wheel_bindtag, "<Button-5>", self._on_mousewheel)

        outer = self.content_frame
        ttk.Label(outer, text="IssueGate", style="Title.TLabel").pack(anchor="w")
        ttk.Label(outer, text="GitHub Issue 智能分诊与开发准入", style="Muted.TLabel").pack(anchor="w", pady=(1, 13))

        self.state_var = tk.StringVar(value="正在检查本机服务…")
        status_row = ttk.Frame(outer, style="Panel.TFrame", padding=(13, 11))
        status_row.pack(fill="x")
        ttk.Label(status_row, text="本机服务", style="PanelMuted.TLabel").pack(anchor="w")
        ttk.Label(status_row, textvariable=self.state_var, style="Panel.TLabel").pack(anchor="w", pady=(3, 0))
        self.detail_var = tk.StringVar(value="首次使用请先填写 DeepSeek API Key；也可以直接查看真实案例。")
        ttk.Label(status_row, textvariable=self.detail_var, style="PanelMuted.TLabel", wraplength=385).pack(anchor="w", pady=(5, 0))

        panel = ttk.Frame(outer, style="Panel.TFrame", padding=14)
        panel.pack(fill="x", pady=(12, 0))
        ttk.Label(panel, text="在线分析设置", style="Section.TLabel").pack(anchor="w")
        ttk.Label(panel, text="DeepSeek API Key（可选）", style="Panel.TLabel").pack(anchor="w", pady=(6, 0))
        ttk.Label(panel, text="只看真实案例无需填写。在线分析使用 DeepSeek，可能产生 API 费用。", style="PanelMuted.TLabel", wraplength=350).pack(anchor="w", pady=(4, 10))
        self.key_var = tk.StringVar()
        self.key_entry = tk.Entry(
            panel,
            textvariable=self.key_var,
            show="•",
            relief="flat",
            bd=0,
            bg="#11141c",
            fg="#edf0fa",
            insertbackground="#edf0fa",
            selectbackground="#565d87",
            highlightthickness=1,
            highlightbackground="#343b4c",
            highlightcolor="#969cf1",
            font=("Segoe UI", 10),
        )
        self.key_entry.pack(fill="x", ipady=8)
        self.remember_var = tk.BooleanVar(value=key_store.has_saved_key())
        self.remember_checkbox = ttk.Checkbutton(panel, text="在这台电脑上加密保存 Key", variable=self.remember_var)
        self.remember_checkbox.pack(anchor="w", pady=(11, 0))
        self.key_help = ttk.Label(panel, text="这台电脑上已有加密保存的 Key。" if self.saved_key else "首次使用请填写 Key；不勾选时只用于这次启动。", style="Muted.TLabel")
        self.key_help.configure(style="PanelMuted.TLabel")
        self.key_help.pack(anchor="w", pady=(4, 0))

        actions = ttk.Frame(outer)
        actions.pack(fill="x", pady=(15, 0))
        ttk.Label(actions, text="快速操作", style="Section.TLabel").pack(anchor="w", pady=(0, 8))
        self.open_button = ttk.Button(actions, text="启动并打开网站", style="Primary.TButton", command=self._open_site)
        self.open_button.pack(fill="x")
        self.demo_button = ttk.Button(actions, text="只看真实案例", style="Secondary.TButton", command=self._open_replay)
        self.demo_button.pack(fill="x", pady=(7, 0))
        self.stop_button = ttk.Button(actions, text="停止本次启动的服务", style="Secondary.TButton", command=self._stop, state="disabled")
        self.stop_button.pack(fill="x", pady=(7, 0))
        self.footer_label = ttk.Label(
            outer,
            text="服务仅监听本机；不会自动评论或修改 GitHub Issue。",
            style="Muted.TLabel",
            wraplength=365,
        )
        self.footer_label.pack(anchor="w", pady=(12, 0))

        self._add_scroll_bindtag(outer)

    def _resize_scroll_content(self, event: tk.Event) -> None:
        self.scroll_canvas.itemconfigure(self._content_window, width=event.width)

    def _update_scroll_region(self, _event: tk.Event | None = None) -> None:
        self.scroll_canvas.configure(scrollregion=self.scroll_canvas.bbox("all"))

    def _add_scroll_bindtag(self, widget: tk.Widget) -> None:
        tags = widget.bindtags()
        if self._wheel_bindtag not in tags:
            widget.bindtags((self._wheel_bindtag, *tags))
        for child in widget.winfo_children():
            self._add_scroll_bindtag(child)

    def _on_mousewheel(self, event: tk.Event) -> str:
        if getattr(event, "num", None) == 4:
            steps = -1
        elif getattr(event, "num", None) == 5:
            steps = 1
        else:
            self._wheel_remainder += int(getattr(event, "delta", 0))
            steps = int(self._wheel_remainder / 120)
            self._wheel_remainder -= steps * 120
        if steps:
            self.scroll_canvas.yview_scroll(-steps, "units")
        return "break"

    def _detect_running_site(self) -> None:
        if self.busy or self.session:
            return
        self.busy = True
        self.open_button.configure(state="disabled")
        self.demo_button.configure(state="disabled")
        thread = threading.Thread(target=self._find_site, daemon=True)
        thread.start()

    def _find_site(self) -> None:
        try:
            from launcher.service_manager import find_site_port, is_compatible_site, is_port_available

            port, reused = find_site_port(first_port=8000, last_port=8015, is_compatible=is_compatible_site, is_available=is_port_available)
            session = SiteSession(url=f"http://127.0.0.1:{port}/", process=None, reused=True) if reused else None
            self._schedule_ui(lambda: self._ready(session))
        except Exception:
            self._schedule_ui(lambda: self._ready(None))

    def _schedule_ui(self, callback) -> bool:
        """Queue UI work only while the Tk window is alive."""
        with self._lifecycle_lock:
            if self._closing:
                return False
            try:
                self.window.after(0, callback)
            except tk.TclError:
                return False
            return True

    def _is_closing(self) -> bool:
        with self._lifecycle_lock:
            return self._closing

    def _ready(self, session: SiteSession | None) -> None:
        self.busy = False
        self.open_button.configure(state="normal")
        self.demo_button.configure(state="normal")
        if session:
            self.session = session
            self.state_var.set("IssueGate 已经在运行")
            self.detail_var.set("可以直接打开网站。启动器不会重复启动或关闭其他窗口的服务；需要更换 Key 时请先停止原服务。")
            self.stop_button.configure(state="disabled")
            self.key_entry.configure(state="disabled")
            self.remember_checkbox.configure(state="disabled")
        else:
            self.state_var.set("IssueGate 尚未启动")

    def _open_site(self) -> None:
        if self.busy:
            return
        if self.session:
            self._open_url(self.session.url)
            return
        self._start(replay=False)

    def _open_replay(self) -> None:
        if self.busy:
            return
        if self.session:
            self._open_url(self.session.url + "?mode=replay#demo")
            return
        self._start(replay=True)

    def _start(self, *, replay: bool) -> None:
        self.busy = True
        self.open_button.configure(state="disabled")
        self.demo_button.configure(state="disabled")
        self.state_var.set("正在启动 IssueGate…")
        self.detail_var.set("首次使用时会自动准备所需组件，请稍候。")
        typed_key = self.key_var.get().strip()
        api_key = typed_key or self.saved_key or ""
        remember = self.remember_var.get()
        self.key_var.set("")
        thread = threading.Thread(target=self._start_in_background, args=(api_key, typed_key, remember, replay), daemon=True)
        thread.start()

    def _start_in_background(self, api_key: str, typed_key: str, remember: bool, replay: bool) -> None:
        try:
            python_exe = prepare_runtime(
                lambda message: self._schedule_ui(lambda message=message: self.state_var.set(message))
            )
            if self._is_closing():
                return
            session = start_site(project_root=PROJECT_ROOT, python_exe=python_exe, log_path=BACKEND_LOG, api_key=api_key)
            with self._lifecycle_lock:
                closing = self._closing
                if not closing:
                    self._pending_session = session
            if closing:
                stop_owned_site(session.process)
                return
            try:
                if not session.reused and typed_key and remember:
                    key_store.save_key(typed_key)
                    self.saved_key = typed_key
                elif not remember and self.saved_key:
                    key_store.clear_saved_key()
                    self.saved_key = None
            except OSError as exc:
                stop_owned_site(session.process)
                with self._lifecycle_lock:
                    if self._pending_session is session:
                        self._pending_session = None
                raise RuntimeError("无法使用 Windows 加密保存 Key。取消加密保存后可继续启动。") from exc
            ignored_typed_key = session.reused and bool(typed_key)
            self._schedule_ui(lambda: self._launched(session, replay, ignored_typed_key))
        except Exception as exc:
            error_message = str(exc)
            self._schedule_ui(lambda message=error_message: self._failed(message))
        finally:
            api_key = ""
            typed_key = ""

    def _launched(self, session: SiteSession, replay: bool, ignored_typed_key: bool = False) -> None:
        with self._lifecycle_lock:
            if self._closing:
                return
            self.session = session
            if self._pending_session is session:
                self._pending_session = None
        self.busy = False
        self.state_var.set("IssueGate 已就绪")
        if ignored_typed_key:
            detail = "已复用正在运行的网站；本次输入的 Key 未应用。"
        else:
            detail = "正在打开真实案例…" if replay else "网站已启动。下次使用时，双击启动文件即可打开。"
        self.detail_var.set(detail)
        self.open_button.configure(text="打开网站", state="normal")
        self.demo_button.configure(state="normal")
        self.stop_button.configure(state="normal" if session.process else "disabled")
        self.key_entry.configure(state="disabled")
        self._open_url(session.url + ("?mode=replay#demo" if replay else ""))

    def _failed(self, message: str) -> None:
        self.busy = False
        self.state_var.set("启动没有完成")
        self.detail_var.set(message)
        self.open_button.configure(state="normal")
        self.demo_button.configure(state="normal")
        self.key_entry.configure(state="normal")
        self.remember_checkbox.configure(state="normal")
        messagebox.showerror("IssueGate 无法启动", message, parent=self.window)

    def _open_url(self, url: str) -> None:
        webbrowser.open(url, new=2)
        self.state_var.set("IssueGate 正在浏览器中运行")

    def _stop(self) -> None:
        if not self.session or self.session.reused:
            return
        stop_owned_site(self.session.process)
        self.session = None
        self.state_var.set("IssueGate 已停止")
        self.detail_var.set("再次点击按钮即可启动。")
        self.open_button.configure(text="启动并打开网站", state="normal")
        self.demo_button.configure(state="normal")
        self.stop_button.configure(state="disabled")
        self.key_entry.configure(state="normal")

    def _close(self) -> None:
        with self._lifecycle_lock:
            if self._closing:
                return
            self._closing = True
            session = self.session or self._pending_session
            self._pending_session = None
        if session and session.process and not session.reused:
            stop_owned_site(session.process)
        self.window.destroy()

    def run(self) -> None:
        self.window.mainloop()


def main() -> None:
    if not PROJECT_ROOT.is_dir():
        raise SystemExit("IssueGate 项目目录不存在。请将启动器放回项目文件夹后重试。")
    IssueGateLauncher().run()


if __name__ == "__main__":
    main()
