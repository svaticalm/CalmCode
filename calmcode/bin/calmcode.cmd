@echo off
setlocal
set "XDG_STATE_HOME=%APPDATA%\CalmCode\state"
set "XDG_CACHE_HOME=%APPDATA%\CalmCode\cache"
set "XDG_CONFIG_HOME=%APPDATA%\CalmCode\config"
set "XDG_DATA_HOME=%APPDATA%\CalmCode\data"
"%~dp0..\calmcode-cli.exe" calmcode %*
exit /b %errorlevel%
