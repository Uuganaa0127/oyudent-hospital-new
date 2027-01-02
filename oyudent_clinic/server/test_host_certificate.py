"""Local-only integration checks for the opt-in Windows TLS helper."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import socket
import ssl
import subprocess
from tempfile import TemporaryDirectory
import unittest


@unittest.skipUnless(os.name == 'nt', 'Windows Framework 4.8 required')
class HostCertificateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        compiler = Path(os.environ['SystemRoot']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
        if not compiler.is_file():
            raise unittest.SkipTest('Framework64 csc.exe not available')
        temporary = TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        cls.root = Path(temporary.name)
        cls.exe = cls.root / 'HostCertificate.exe'
        source = Path(__file__).resolve().parents[1] / 'tool/HostCertificate.cs'
        subprocess.run([compiler, '/nologo', '/target:exe', '/out:' + str(cls.exe), source],
                       check=True, timeout=25)

    def helper(self, ip, folder, expected):
        result = subprocess.run([self.exe, ip, folder], capture_output=True, timeout=25)
        self.assertEqual(result.returncode, expected, result.stderr)

    def test_reject_non_private_and_existing_directories(self):
        dest = self.root / 'refuse'
        for address in ['0.0.0.0', '127.1', '203.0.113.10', '172.32.1.1', '::1', 'host']:
            self.helper(address, dest, 2)
            self.assertFalse(dest.exists())
        dest.mkdir()
        self.helper('10.0.0.2', dest, 1)
        self.assertEqual(list(dest.iterdir()), [])

    def test_python_tls_identity_and_pem_compatibility(self):
        for address in ('127.0.0.1', '192.168.1.78'):
            folder = self.root / address
            self.helper(address, folder, 0)
            public = folder / 'cert.pem'
            private = folder / 'key.pem'
            original = public.read_bytes(), private.read_bytes()
            self.assertTrue(original[0].startswith(b'-----BEGIN CERTIFICATE-----'))
            self.assertTrue(original[1].startswith(b'-----BEGIN PRIVATE KEY-----'))
            self.helper(address, folder, 1)
            self.assertEqual(original, (public.read_bytes(), private.read_bytes()))
            server = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            server.load_cert_chain(public, private)
            client = ssl.create_default_context(cafile=str(public))
            with socket.socket() as listener:
                listener.bind(('127.0.0.1', 0))
                listener.settimeout(5)
                listener.listen(2)

                def serve():
                    peer, _ = listener.accept()
                    with peer:
                        peer.settimeout(5)
                        with server.wrap_socket(peer, server_side=True) as channel:
                            channel.sendall(b'!')

                with ThreadPoolExecutor(max_workers=1) as pool:
                    future = pool.submit(serve)
                    with socket.create_connection(listener.getsockname(), timeout=5) as peer:
                        with client.wrap_socket(peer, server_hostname=address) as tls:
                            self.assertIn(('IP Address', address), tls.getpeercert()['subjectAltName'])
                            self.assertEqual(tls.recv(1), b'!')
                    future.result(5)
                    failed = pool.submit(serve)
                    with socket.create_connection(listener.getsockname(), timeout=5) as peer:
                        with self.assertRaises(ssl.SSLCertVerificationError):
                            client.wrap_socket(peer, server_hostname='192.168.1.79')
                    # Windows may reset the server socket after the client rejects the wrong IP.
                    with self.assertRaises((ssl.SSLError, ConnectionResetError)):
                        failed.result(5)


if __name__ == '__main__':
    unittest.main()
