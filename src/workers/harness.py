import io
import linecache
import os
import shutil
import tempfile
import sys
import tokenize
import traceback

USER_FILE = "main.py"


def _install_virtual_asyncio():
    """asyncio.run on a simulated clock: sleeps finish instantly, but loop.time() still adds up.

    The browser runtime can't block while waiting, so this keeps async lessons
    working the same way on every platform.
    """
    import asyncio
    import asyncio.base_events as base_events
    import asyncio.events as events

    class _Selector:
        def __init__(self, loop):
            self._loop = loop

        def select(self, timeout=None):
            if timeout:
                self._loop._now += timeout
            return []

        def close(self):
            pass

    class VirtualLoop(base_events.BaseEventLoop):
        def __init__(self):
            super().__init__()
            self._now = 0.0
            self._selector = _Selector(self)

        def time(self):
            return self._now

        def _process_events(self, event_list):
            pass

        def _write_to_self(self):
            pass

    def run(main, *, debug=None, loop_factory=None):
        outer = events._get_running_loop()
        events._set_running_loop(None)
        loop = VirtualLoop()
        try:
            return loop.run_until_complete(main)
        finally:
            loop.close()
            events._set_running_loop(outer)

    asyncio.run = run


_install_virtual_asyncio()
TEST_FILE = "<tests>"


def _register_source(filename, source):
    linecache.cache[filename] = (len(source), None, source.splitlines(True), filename)


def _format_exception(exc):
    if isinstance(exc, SyntaxError) and exc.filename == USER_FILE:
        text = "".join(traceback.format_exception_only(type(exc), exc))
        return {"type": type(exc).__name__, "message": exc.msg, "line": exc.lineno, "traceback": text}

    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == USER_FILE]
    parts = []
    if frames:
        parts.append("Traceback (most recent call last):\n")
        parts.extend(traceback.format_list(frames))
    parts.extend(traceback.format_exception_only(type(exc), exc))
    return {
        "type": type(exc).__name__,
        "message": str(exc),
        "line": frames[-1].lineno if frames else None,
        "traceback": "".join(parts),
    }


class _Tee(io.TextIOBase):
    def __init__(self, inner):
        self.inner = inner
        self.buffer_ = io.StringIO()

    def write(self, text):
        self.buffer_.write(text)
        return self.inner.write(text)

    def flush(self):
        self.inner.flush()

    def getvalue(self):
        return self.buffer_.getvalue()


class _LineInput(io.TextIOBase):
    """Unbuffered stdin that asks the host for exactly one line per read."""

    def __init__(self, fetch):
        self._fetch = fetch

    def readable(self):
        return True

    def readline(self, size=-1):
        line = self._fetch()
        return f"{line}\n" if isinstance(line, str) else ""

    def read(self, size=-1):
        chunks = []
        while (line := self.readline()):
            chunks.append(line)
        return "".join(chunks)


def install_stdin(fetch):
    sys.stdin = _LineInput(fetch)


_workdir = None


def _fresh_workdir():
    """Give every run an empty folder so files from earlier runs can't leak in."""
    global _workdir
    if _workdir:
        os.chdir("/")
        shutil.rmtree(_workdir, ignore_errors=True)
    _workdir = tempfile.mkdtemp(prefix="run-")
    os.chdir(_workdir)


def _fresh_namespace():
    return {"__name__": "__main__", "__builtins__": __builtins__}


def _execute(source, namespace):
    _register_source(USER_FILE, source)
    try:
        exec(compile(source, USER_FILE, "exec"), namespace)
    except SystemExit:
        pass
    except BaseException as exc:
        return _format_exception(exc)
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
    return None


def run(source):
    _fresh_workdir()
    return {"error": _execute(source, _fresh_namespace())}


def _strip_comments(source):
    lines = source.splitlines(True)
    try:
        for tok in tokenize.generate_tokens(io.StringIO(source).readline):
            if tok.type == tokenize.COMMENT:
                row, col = tok.start
                line = lines[row - 1]
                lines[row - 1] = line[:col] + line[col + len(tok.string):]
    except (tokenize.TokenError, SyntaxError):
        pass
    return "".join(lines)


_LOOSE_DROP = str.maketrans("", "", ",.!")


def loose(text):
    """Lower-case, drop commas/full stops/exclamation marks and squeeze spaces."""
    lines = [" ".join(line.translate(_LOOSE_DROP).lower().split()) for line in str(text).splitlines()]
    return "\n".join(lines).strip()


class LooseText(str):
    """Program output that forgives capital letters and minor punctuation in `in` and `.count()` checks."""

    def __contains__(self, item):
        return str.__contains__(self, item) or loose(item) in loose(self)

    def count(self, sub, *args):
        exact = str.count(self, sub, *args)
        return exact or loose(self).count(loose(sub))


def _make_helpers(source, output, strict=False):
    wrap = str if strict else LooseText
    def capture(fn, *args, **kwargs):
        """Call fn and return (return_value, printed_text)."""
        saved = sys.stdout
        sys.stdout = buf = io.StringIO()
        try:
            value = fn(*args, **kwargs)
        finally:
            sys.stdout = saved
        return value, buf.getvalue()

    def run_program(stdin_lines=()):
        """Re-run the learner's whole program with the given input lines; return its output."""
        saved_out, saved_in = sys.stdout, sys.stdin
        sys.stdout = buf = io.StringIO()
        sys.stdin = io.StringIO("".join(f"{line}\n" for line in stdin_lines))
        try:
            exec(compile(source, USER_FILE, "exec"), _fresh_namespace())
        finally:
            sys.stdout, sys.stdin = saved_out, saved_in
        return wrap(buf.getvalue())

    return {"OUTPUT": wrap(output), "SOURCE": source, "CODE": _strip_comments(source), "capture": capture, "run_program": run_program}


def _describe(name, fn):
    doc = (fn.__doc__ or "").strip()
    if doc:
        return doc.splitlines()[0]
    return name.removeprefix("test_").replace("_", " ").capitalize()


def grade(source, test_code, strict=False):
    _fresh_workdir()
    namespace = _fresh_namespace()
    tee = _Tee(sys.stdout)
    sys.stdout = tee
    try:
        error = _execute(source, namespace)
    finally:
        sys.stdout = tee.inner
    output = tee.getvalue()
    if error:
        return {"error": error, "stdout": output, "tests": []}

    before = set(namespace)
    namespace.update(_make_helpers(source, output, strict))
    _register_source(TEST_FILE, test_code)
    try:
        exec(compile(test_code, TEST_FILE, "exec"), namespace)
    except BaseException as exc:
        return {
            "error": None,
            "stdout": output,
            "tests": [{"name": "Test suite", "passed": False, "message": f"{type(exc).__name__}: {exc}"}],
        }

    tests = []
    for name, fn in list(namespace.items()):
        if name in before or not name.startswith("test_") or not callable(fn):
            continue
        label = _describe(name, fn)
        saved = sys.stdout
        sys.stdout = io.StringIO()
        try:
            fn()
            tests.append({"name": label, "passed": True, "message": ""})
        except AssertionError as exc:
            tests.append({"name": label, "passed": False, "message": str(exc) or "Not quite right yet."})
        except BaseException as exc:
            info = _format_exception(exc)
            where = f" (line {info['line']})" if info["line"] else ""
            tests.append({"name": label, "passed": False, "message": f"{info['type']}: {info['message']}{where}"})
        finally:
            sys.stdout = saved
    return {"error": None, "stdout": output, "tests": tests}
