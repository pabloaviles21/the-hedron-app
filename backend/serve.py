"""Desktop server entry point with a graceful stop available to the local UI."""

import argparse

import uvicorn

from backend.services.runtime import runtime


def main():
    parser = argparse.ArgumentParser(description="The Hedron · servidor local")
    parser.add_argument("--host", choices=["127.0.0.1", "localhost", "::1"], default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    server = uvicorn.Server(
        uvicorn.Config(
            "backend.main:app",
            host=args.host,
            port=args.port,
            workers=1,
            timeout_graceful_shutdown=30,
        )
    )
    runtime.stop = lambda: setattr(server, "should_exit", True)
    try:
        server.run()
    finally:
        runtime.stop = None


if __name__ == "__main__":
    main()
