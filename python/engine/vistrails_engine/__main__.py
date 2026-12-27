"""Runs workflows for another program, which writes requests and reads events, each a line of JSON.

    {"id": 1, "run": {"file": "/a/gcd.vt", "version": 121, "folder": "/a/results"}}

Each event has the `id` of its request. The last one is `{"event": "end", "ok": true}`, with an `error` if nothing could
run. To stop a workflow, end the process.
"""
import json
import os
import sys
import tempfile


def main():
    requests = os.fdopen(os.dup(0), encoding="utf-8")
    events = os.fdopen(os.dup(1), "w", encoding="utf-8")
    # Workflows and libraries can use the usual streams, and must not get in between.
    os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
    os.dup2(2, 1)

    def send(event):
        events.write(json.dumps(event) + "\n")
        events.flush()

    os.environ.setdefault("MPLBACKEND", "Agg")
    if "SSL_CERT_FILE" not in os.environ:
        import certifi

        os.environ["SSL_CERT_FILE"] = certifi.where()
    from vistrails_engine.engine import Engine

    home = os.environ.get("VISTRAILS_ENGINE_HOME") or os.path.join(tempfile.gettempdir(), "vistrails-engine")
    engine = Engine(home)
    send({"event": "ready"})
    for line in requests:
        request = json.loads(line)
        number, run = request["id"], request["run"]

        def report(event, number=number):
            send({"id": number, **event})

        end = {"event": "end"}
        try:
            end["ok"] = engine.run(run["file"], run["version"], run["folder"], report)
        except Exception as error:
            end.update(ok=False, error=str(error) or type(error).__name__)
        report(end)
    # Old libraries can hang or crash while Python cleans up.
    os._exit(0)


if __name__ == "__main__":
    main()
