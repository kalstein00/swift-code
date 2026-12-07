"""Interrupt disposable SSH test connections using a loopback relay."""

import argparse
import asyncio
from pathlib import Path


async def pipe(reader, writer):
    while block := await reader.read(65536):
        writer.write(block)
        await writer.drain()


async def wait_for_disconnect(marker):
    while not marker.exists():
        await asyncio.sleep(0.05)


async def main(control, target_port):
    offline = control / "offline"

    async def connect(reader, writer):
        if offline.exists():
            writer.close()
            return
        upstream_writer = None
        try:
            upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", target_port)
            tasks = [
                asyncio.create_task(pipe(reader, upstream_writer)),
                asyncio.create_task(pipe(upstream_reader, writer)),
                asyncio.create_task(wait_for_disconnect(offline)),
            ]
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        finally:
            writer.close()
            if upstream_writer:
                upstream_writer.close()

    server = await asyncio.start_server(connect, "127.0.0.1", 0)
    (control / "port").write_text(str(server.sockets[0].getsockname()[1]), encoding="ascii")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("control", type=Path)
    parser.add_argument("target_port", type=int)
    args = parser.parse_args()
    asyncio.run(main(args.control, args.target_port))
