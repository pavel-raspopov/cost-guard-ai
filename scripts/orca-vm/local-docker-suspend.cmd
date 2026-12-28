@echo off
setlocal
set "SCRIPT=%~dp0local-docker-suspend.sh"
set "SCRIPT=%SCRIPT:\=/%"
set "GIT_BASH=%ProgramFiles%\Git\bin\bash.exe"
if exist "%GIT_BASH%" goto git_bash
where bash >nul 2>nul
if errorlevel 1 (
  echo [local-docker] ERROR: Git Bash ^(bash.exe^) not found. 1>&2
  exit /b 1
)
bash "%SCRIPT%" %*
exit /b %ERRORLEVEL%
:git_bash
"%GIT_BASH%" "%SCRIPT%" %*
exit /b %ERRORLEVEL%
