"""Exercise the installed station code with fake records and loopback TLS only."""
import json
from pathlib import Path
import ssl
import sys
import unittest


def run(server, fixture):
    # Load the verified bundle first. Import test fixtures from the checkout only.
    sys.path.insert(0, str(server))
    import desktop_app, stations, chairs, hospital, preview
    for module in (desktop_app, stations, chairs, hospital, preview):
        if Path(module.__file__).parent.resolve() != server.resolve():
            raise RuntimeError(f'{module.__name__} was not loaded from the bundle')
    sys.path.append(str(fixture))
    from test_stations import Workstation

    class UnrelatedClinic(Workstation):
        pass

    class PinnedClinic(Workstation):
        def test_certificate_substitution(self):
            ip = '127.0.0.1'
            self.server.authority = f'{ip}:{self.server.server_port}'
            self.server.origin = 'https://' + self.server.authority
            # Two self-signed certificates for the same loopback IP. Only the
            # server identified by the selected connection file should work.
            UnrelatedClinic.setUpClass()
            self.addCleanup(UnrelatedClinic.doClassCleanups)
            for cert, correct in [(self.cert, True), (UnrelatedClinic.cert, False)]:
                link = self.path.parent / 'clinic.oyuhospital'
                link.write_text(json.dumps(stations.connection_info(ip, cert.read_text())))
                _, trust = stations.load_connection(link, allow_local=True)
                args = (ip, trust, 'GET', '/api/status', {}, None, self.server.server_port)
                if correct:
                    status, _, data = stations.remote(*args)
                    self.assertEqual(status, 200)
                    self.assertIs(json.loads(data)['setup'], False)
                else:
                    # The server may receive a TLS alert after the client
                    # rejects the certificate. Keep unexpected failures visible.
                    default_error = self.server.handle_error

                    def on_error(request, address):
                        error = sys.exc_info()[1]
                        if not isinstance(error, ssl.SSLError) or error.reason != 'TLSV1_ALERT_UNKNOWN_CA':
                            default_error(request, address)

                    self.server.handle_error = on_error
                    with self.assertRaises(ssl.SSLCertVerificationError):
                        stations.remote(*args)

    suite = unittest.TestSuite(PinnedClinic(name) for name in
                               ('test_paired_session', 'test_certificate_substitution'))
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful() or result.skipped:
        raise RuntimeError('Pairing verification failed or was skipped. Check OpenSSL CLI.')


if __name__ == '__main__':
    run(Path(sys.argv[1]), Path(__file__).resolve().parents[2] / 'server')
