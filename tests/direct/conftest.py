"""Test configuration.

Windows workaround: the gltest direct loader injects the encoded message by
writing it to a temp file, duplicating that file descriptor onto stdin, and then
immediately ``os.unlink``-ing the path. On POSIX, unlinking an open file is
legal; on Windows it raises ``PermissionError`` (WinError 32) because the file
still has an open handle (stdin). We defer those deletions to process exit so
the harness can run unmodified.
"""

import atexit
import os
import sys


def _install_windows_unlink_workaround() -> None:
    if sys.platform != "win32":
        return

    real_unlink = os.unlink
    pending: list[str] = []

    def safe_unlink(path, *args, **kwargs):
        try:
            real_unlink(path, *args, **kwargs)
        except PermissionError:
            # File handle still open (duped onto stdin). Retry at process exit.
            pending.append(os.fspath(path))

    os.unlink = safe_unlink

    @atexit.register
    def _cleanup_pending() -> None:
        for path in pending:
            try:
                real_unlink(path)
            except OSError:
                pass


_install_windows_unlink_workaround()
