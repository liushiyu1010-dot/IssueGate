@echo off
setlocal
cd /d "%~dp0"
set "LAUNCHER=%~dp0launcher\app.py"

if exist "%~dp0IssueGate.exe" (
  start "" "%~dp0IssueGate.exe"
  exit /b 0
)

if exist "%~dp0runtime\python\" (
  if exist "%~dp0runtime\python\pythonw.exe" (
    start "" "%~dp0runtime\python\pythonw.exe" "%LAUNCHER%"
    exit /b 0
  )
  if exist "%~dp0runtime\python\python.exe" (
    start "" "%~dp0runtime\python\python.exe" "%LAUNCHER%"
    exit /b 0
  )
  echo IssueGate 发布包缺少 runtime\python\python.exe。
  echo 请重新解压完整安装包后再次双击本文件。
  pause
  exit /b 1
)

if exist "%~dp0.venv\Scripts\pythonw.exe" (
  start "" "%~dp0.venv\Scripts\pythonw.exe" "%LAUNCHER%"
  exit /b 0
)

where pyw.exe >nul 2>&1
if not errorlevel 1 (
  start "" pyw.exe -3 "%LAUNCHER%"
  exit /b 0
)

where pythonw.exe >nul 2>&1
if not errorlevel 1 (
  start "" pythonw.exe "%LAUNCHER%"
  exit /b 0
)

echo IssueGate 需要 Python 3.10 或更新版本。
echo 请安装 Python 后再次双击本文件：
echo https://www.python.org/downloads/windows/
echo 首次启动时，IssueGate 会自动安装所需组件，不需要手动输入命令。
pause
