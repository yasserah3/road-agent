"""Space checks and actionable errors for workspace writes."""
import errno
import shutil
from pathlib import Path

RESERVE = 8 * 1048576


class StorageFullError(OSError):
    pass


def is_full(error):
    return isinstance(error,OSError) and (error.errno in (errno.ENOSPC,getattr(errno,'EDQUOT',-1)) or getattr(error,'winerror',None) in (39,112))


def usage(path):
    folder=Path(path).resolve()
    while not folder.is_dir() and folder!=folder.parent:folder=folder.parent
    return shutil.disk_usage(folder)


def message(path,required=None):
    text='The filesystem could not allocate enough disk space for this workspace write.'
    try:text+=f' Available: {usage(path).free/1048576:,.1f} MB.'
    except OSError:pass
    if required is not None:text+=f' This write needs at least {required/1048576:,.1f} MB, including temporary-file space.'
    return text+f' Workspace location: {Path(path).resolve()}. Free space on this drive, or move the complete workspace to another drive and update workspace.txt or RTA_WORKSPACE before restarting the server.'


def require_space(path,size):
    required=size+RESERVE
    if usage(Path(path).parent).free<required:
        raise StorageFullError(errno.ENOSPC,message(Path(path).parent,required))
