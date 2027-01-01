"""Start the Windows preview and keep its loopback API alive until exit."""
from contextlib import contextmanager
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hospital


@contextmanager
def serve(database, port, phone=None, *, passport_origin=None, fiscal=False):
    with ThreadingHTTPServer(('127.0.0.1', port), hospital.Handler) as server:
        database.parent.mkdir(parents=True, exist_ok=True)
        hospital.init(database)
        if database.with_name(database.name + '.equipment').is_dir() and hospital.equipment_available():
            hospital.equipment_module().restore(database)
        server.database = database
        server.phone = phone
        server.passport_origin = passport_origin
        server.fiscal = fiscal
        worker = Thread(target=server.serve_forever, args=(0.1,), daemon=True)
        worker.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            worker.join()
            hospital.stop_equipment(database)


def check():
    with TemporaryDirectory() as scratch:
        with serve(Path(scratch) / 'sample.sqlite', 0) as port:
            conn = HTTPConnection('127.0.0.1', port, timeout=5)
            try:
                conn.request('GET', '/api/status')
                response = conn.getresponse()
                if response.status != 200 or json.loads(response.read()) != {'setup': True}:
                    raise RuntimeError('The packaged clinic API check failed.')
                hospital.request_module()
            finally:
                conn.close()


def main():
    if sys.argv[1:] == ['--check']:
        check()
        return 0
    data = Path(os.environ['LOCALAPPDATA']) / 'Oyudent' / 'HospitalPreview' / 'test.sqlite'
    native = HERE.parent / 'app' / 'oyudent_clinic.exe'
    with serve(data, 8795):
        return subprocess.call([str(native)], cwd=native.parent)


if __name__ == '__main__':
    sys.exit(main())
