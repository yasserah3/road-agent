"""Desktop file selection without a Tk dependency on Windows."""
import ctypes
import os
from ctypes import wintypes


class OpenFileNameW(ctypes.Structure):
    _fields_ = [
        ('lStructSize', wintypes.DWORD), ('hwndOwner', wintypes.HWND),
        ('hInstance', wintypes.HINSTANCE), ('lpstrFilter', wintypes.LPCWSTR),
        ('lpstrCustomFilter', wintypes.LPWSTR), ('nMaxCustFilter', wintypes.DWORD),
        ('nFilterIndex', wintypes.DWORD), ('lpstrFile', wintypes.LPWSTR),
        ('nMaxFile', wintypes.DWORD), ('lpstrFileTitle', wintypes.LPWSTR),
        ('nMaxFileTitle', wintypes.DWORD), ('lpstrInitialDir', wintypes.LPCWSTR),
        ('lpstrTitle', wintypes.LPCWSTR), ('Flags', wintypes.DWORD),
        ('nFileOffset', wintypes.WORD), ('nFileExtension', wintypes.WORD),
        ('lpstrDefExt', wintypes.LPCWSTR), ('lCustData', ctypes.c_ssize_t),
        ('lpfnHook', ctypes.c_void_p), ('lpTemplateName', wintypes.LPCWSTR),
        ('pvReserved', ctypes.c_void_p), ('dwReserved', wintypes.DWORD),
        ('FlagsEx', wintypes.DWORD),
    ]


def available():
    """Whether this computer can show the desktop file window (Windows, or a desktop session)."""
    if os.name == 'nt':
        return True
    if not (os.environ.get('DISPLAY') or os.environ.get('WAYLAND_DISPLAY')) and not os.uname().sysname == 'Darwin':
        return False
    try:
        import tkinter  # noqa: F401
        return True
    except ImportError:
        return False


def choose_html_file():
    if os.name != 'nt':
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        try:
            return filedialog.askopenfilename(parent=root, title='Link original Road Agent HTML',
                                             filetypes=[('Road Agent HTML', '*.html')])
        finally:
            root.destroy()
    # The Windows common dialog runs on this request thread. No Tk/Tcl or
    # external helper process is required. NOCHANGEDIR preserves server paths.
    library = ctypes.WinDLL('comdlg32', use_last_error=True)
    choose = library.GetOpenFileNameW
    choose.argtypes = [ctypes.POINTER(OpenFileNameW)]
    choose.restype = wintypes.BOOL
    error = library.CommDlgExtendedError
    error.argtypes = []
    error.restype = wintypes.DWORD
    filename = ctypes.create_unicode_buffer(32768)
    options = OpenFileNameW()
    options.lStructSize = ctypes.sizeof(options)
    # owned by the window in front (the browser): the file window opens on top of it, not behind
    try:
        options.hwndOwner = ctypes.windll.user32.GetForegroundWindow()
    except (AttributeError, OSError):
        pass
    options.lpstrFilter = 'Road Agent HTML (*.html)\0*.html\0\0'
    options.nFilterIndex = 1
    options.lpstrFile = ctypes.cast(filename, wintypes.LPWSTR)
    options.nMaxFile = len(filename)
    options.lpstrTitle = 'Link original Road Agent HTML file'
    options.lpstrDefExt = 'html'
    options.Flags = 0x80000 | 0x1000 | 0x800 | 0x8 | 0x2000000
    if choose(ctypes.byref(options)):
        return filename.value
    code = error()
    if code:
        raise OSError('Windows file chooser could not open (code 0x%04x).' % code)
    return ''  # Cancelled, rather than a failed link.


def choose_save_file(title, folder, name, ext, label):
    """The desktop Save As window, opened in folder with name.ext filled in: the full path chosen, or '' (cancelled)."""
    if os.name != 'nt':
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        try:
            return filedialog.asksaveasfilename(parent=root, title=title, initialdir=folder or None,
                                                initialfile=name + ext, defaultextension=ext,
                                                filetypes=[(label, '*' + ext)]) or ''
        finally:
            root.destroy()
    library = ctypes.WinDLL('comdlg32', use_last_error=True)
    choose = library.GetSaveFileNameW
    choose.argtypes = [ctypes.POINTER(OpenFileNameW)]
    choose.restype = wintypes.BOOL
    error = library.CommDlgExtendedError
    error.argtypes = []
    error.restype = wintypes.DWORD
    filename = ctypes.create_unicode_buffer(name + ext, 32768)
    options = OpenFileNameW()
    options.lStructSize = ctypes.sizeof(options)
    try:
        options.hwndOwner = ctypes.windll.user32.GetForegroundWindow()
    except (AttributeError, OSError):
        pass
    options.lpstrFilter = '%s (*%s)\0*%s\0\0' % (label, ext, ext)
    options.nFilterIndex = 1
    options.lpstrFile = ctypes.cast(filename, wintypes.LPWSTR)
    options.nMaxFile = len(filename)
    options.lpstrInitialDir = folder or None
    options.lpstrTitle = title
    options.lpstrDefExt = ext.lstrip('.')
    # explorer style, the folder must exist, the server's folder kept, asks before replacing a file, not in recent files
    options.Flags = 0x80000 | 0x800 | 0x8 | 0x2 | 0x4 | 0x2000000
    if choose(ctypes.byref(options)):
        return filename.value
    code = error()
    if code:
        raise OSError('Windows Save As window could not open (code 0x%04x).' % code)
    return ''
