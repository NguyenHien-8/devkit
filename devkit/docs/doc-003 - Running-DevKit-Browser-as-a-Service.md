---
id: doc-003
title: Running DevKit Browser as a Service
type: guide
created_date: '2026-04-25'
updated_date: '2026-11-16T20:20:00Z'
---
# Running DevKit as a Service

`devkit browser --no-open` keeps the Web UI running without opening a browser tab. This is useful when you want a long-lived local dashboard that starts on boot and restarts on failure.

With default settings, the service listens only on `127.0.0.1`, so it is available on the same machine and is not exposed to other devices on the LAN or VPN.

Pick the recipe that matches your OS.

> [!NOTE]
> Running more than one DevKit project on the same machine? Each project needs its own service name and its own port. The examples below use `<project>` as a placeholder. Replace it with a short slug per project, such as `work` or `personal`, and assign distinct ports, such as `6420` and `6421`.

## Linux / WSL2 (systemd user unit)

Create `~/.config/systemd/user/devkit-browser-<project>.service`, for example `devkit-browser-work.service`:

```ini
[Unit]
Description=DevKit Browser (<project>)
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/your/project
ExecStart=/usr/local/bin/devkit browser --no-open --port 6420
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

Enable linger so the unit can start at boot without an active terminal session, then enable the service:

```bash
sudo loginctl enable-linger "$USER"
systemctl --user daemon-reload
systemctl --user enable --now devkit-browser-<project>.service

# Check status or follow logs
systemctl --user status devkit-browser-<project>
journalctl --user -u devkit-browser-<project> -f
```

Adjust the `ExecStart` path to match `which devkit` on your system. For users with many projects, a systemd [template unit](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html#Description) such as `devkit-browser@.service` with `%i` can reduce repetition.

## macOS (launchd LaunchAgent)

Create `~/Library/LaunchAgents/md.devkit.browser.<project>.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>md.devkit.browser.&lt;project&gt;</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/devkit</string>
    <string>browser</string>
    <string>--no-open</string>
    <string>--port</string>
    <string>6420</string>
  </array>
  <key>WorkingDirectory</key><string>/path/to/your/project</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/devkit-browser-&lt;project&gt;.out.log</string>
  <key>StandardErrorPath</key><string>/tmp/devkit-browser-&lt;project&gt;.err.log</string>
</dict>
</plist>
```

Load it:

```bash
launchctl load -w ~/Library/LaunchAgents/md.devkit.browser.<project>.plist
```

Use `/usr/local/bin/devkit` on Intel Macs, or the path returned by `which devkit`. The `Label` must be unique per project because launchd refuses to load two agents with the same label.

## Windows (Task Scheduler or NSSM)

For a setup that runs when you log in, register a Scheduled Task from PowerShell:

```powershell
$action  = New-ScheduledTaskAction -Execute "devkit.exe" `
            -Argument "browser --no-open --port 6420" `
            -WorkingDirectory "C:\path\to\your\project"
$trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "DevKit Browser (<project>)" -Action $action -Trigger $trigger
```

For a true background service that starts before login and auto-restarts on failure, wrap the command with [NSSM](https://nssm.cc/):

```powershell
nssm install DevKitBrowser_<project> "C:\path\to\devkit.exe" "browser --no-open --port 6420"
nssm set DevKitBrowser_<project> AppDirectory "C:\path\to\your\project"
nssm start DevKitBrowser_<project>
```

Both `TaskName` and the NSSM service name must be unique per project.
