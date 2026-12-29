"""Run a synthetic scan through the loopback API. Requires the local anatomy checkpoint."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import threading
import urllib.request
import numpy as np
import server
from phantom_test import sample

def check(source=sample, verify=None):
    spec, volume = source()
    with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as srv:
        srv.address = "127.0.0.1:" + str(srv.server_port)
        url = "http://" + srv.address
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            html = urllib.request.urlopen(url + "/index.html").read()
            assert b'anatomy-ai" content="enabled"' in html
            for name in ("anatomy.js","anatomy-ai.js","tooth-ai.js","gpu.js"):
                assert urllib.request.urlopen(url + "/" + name).status == 200
            req = urllib.request.Request(url + "/segment", data=volume.tobytes(), headers={
                "Origin":url,"X-Viewer":server.TOKEN,"X-Method":"anatomy","X-Job":"synthetic",
                "X-Shape":",".join(map(str,volume.shape)),"X-Step":",".join(map(str,spec["step"][::-1]))})
            with urllib.request.urlopen(req, timeout=600) as response:
                shape = tuple(map(int,response.headers["X-Shape"].split(",")))
                labels = np.frombuffer(response.read(), np.uint8).reshape(shape)
            ids = np.unique(labels)
            assert ids.max() <= 42 and (ids > 10).any()
            if verify:
                return verify(spec,labels)
            print("Synthetic API smoke test passed. Predicted tooth classes:",sum(ids>10),
                  "Ground truth: 28. This does not test clinical accuracy.")
        finally:
            srv.shutdown()

if __name__ == "__main__":
    check()
