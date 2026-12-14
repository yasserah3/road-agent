"""
Runs the update the About window's Update button asks for (started by app/about.py):

  1. waits for the server that started it to stop (on Windows by its process id, elsewhere its stdin
     closes when that process ends) and for the port to be free;
  2. runs git-update.bat in its own folder, showing its output here and keeping it in
     <dir>/update.log, with the result in <dir>/update.json;
  3. starts "python server.py" again in the program folder, in this window, and stays with it
     (Ctrl+C here stops the server, as in the window it was started from before).

Standard library only.
"""
import argparse
import json
import os
import socket
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def port_busy(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(('127.0.0.1', port)) == 0


def wait_pid(pid, limit=90):
    """Windows: waits for the process with this id to end."""
    import ctypes
    k = ctypes.windll.kernel32
    k.OpenProcess.restype = ctypes.c_void_p
    k.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    h = k.OpenProcess(0x00100000, False, int(pid))          # SYNCHRONIZE; none: it has ended already
    if h:
        k.WaitForSingleObject(h, int(limit * 1000))
        k.CloseHandle(h)


def wait_parent(limit=90):
    """Elsewhere: stdin is a pipe from the server, closed when that process ends."""
    done = threading.Event()

    def read():
        try:
            sys.stdin.buffer.read()
        except Exception:
            pass
        done.set()
    threading.Thread(target=read, daemon=True).start()
    done.wait(limit)


def decode(b):
    try:
        return b.decode('utf-8')
    except UnicodeDecodeError:
        return b.decode('oem' if os.name == 'nt' else 'latin-1', 'replace')


def git_short(cwd):
    try:
        r = subprocess.run(['git', '-C', str(cwd), 'rev-parse', '--short', 'HEAD'], capture_output=True,
                           timeout=15, stdin=subprocess.DEVNULL)
        return r.stdout.decode().strip() if r.returncode == 0 else None
    except (OSError, subprocess.SubprocessError):
        return None


def run_script(script, log, limit=900):
    if os.name == 'nt':
        cmd = [os.environ.get('COMSPEC', 'cmd.exe'), '/c', script.name]
    else:
        cmd = ['sh', script.name]
    p = subprocess.Popen(cmd, cwd=str(script.parent), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT)
    killed = []
    timer = threading.Timer(limit, lambda: (killed.append(1), p.kill()))
    timer.start()
    try:
        for raw in iter(p.stdout.readline, b''):
            line = decode(raw).rstrip('\r\n')
            print('  ' + line, flush=True)
            log.write(line + '\n')
            log.flush()
        code = p.wait()
    finally:
        timer.cancel()
    if killed:
        log.write('(stopped after %d minutes)\n' % (limit // 60))
    return code


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--script', required=True)
    ap.add_argument('--dir', required=True)
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--version', default='')
    ap.add_argument('--commit', default='')
    ap.add_argument('--pid', type=int, default=0)
    a = ap.parse_args()
    root, script, d = Path(a.root), Path(a.script), Path(a.dir)
    if os.name == 'nt':
        try:
            import ctypes
            ctypes.windll.kernel32.SetConsoleTitleW('Road Texture Agent')
        except Exception:
            pass
    print('\n  Road Texture Agent: update\n  Waiting for the server to stop...', flush=True)
    if os.name == 'nt':
        try:
            wait_pid(a.pid)
        except Exception:
            pass
    else:
        wait_parent()
    for _ in range(120):
        if not port_busy(a.port):
            break
        time.sleep(0.25)
    d.mkdir(parents=True, exist_ok=True)
    info = {'at': now(), 'script': str(script), 'version_before': a.version, 'commit_before': a.commit or None}
    print('  Running %s in %s\n' % (script.name, script.parent), flush=True)
    with open(d / 'update.log', 'w', encoding='utf-8') as log:
        log.write('> %s   (%s)\n' % (script, info['at']))
        try:
            code = run_script(script, log)
        except OSError as e:
            log.write('Could not run it: %s\n' % e)
            print('  Could not run it: %s' % e, flush=True)
            code = -1
    info.update(code=code, ok=code == 0, finished=now(), commit_after=git_short(root))
    try:
        (d / 'update.json').write_text(json.dumps(info, indent=1), encoding='utf-8')
    except OSError:
        pass
    print('\n  %s (exit code %s). Starting the server again...\n' % ('Update finished' if code == 0 else 'Update FAILED', code),
          flush=True)
    # on Windows it shares this window (keyboard and output) as when started by hand;
    # elsewhere stdin was the pipe from the old server, closed now
    server = subprocess.Popen([sys.executable, 'server.py'], cwd=str(root),
                              stdin=None if os.name == 'nt' else subprocess.DEVNULL)
    while True:
        try:
            rc = server.wait()
            break
        except KeyboardInterrupt:       # Ctrl+C reaches the server too; it stops by itself
            continue
    if rc not in (0, None) and os.name == 'nt':
        try:
            input('\n  The server stopped with an error (exit code %s). Press Enter to close this window...' % rc)
        except (EOFError, KeyboardInterrupt, OSError):
            pass


if __name__ == '__main__':
    main()
