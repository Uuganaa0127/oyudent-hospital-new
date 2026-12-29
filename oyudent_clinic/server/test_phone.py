"""Use a blank 96 by 72 test JPEG with no patient or device details."""
import base64
from http.client import HTTPConnection
import json
import unittest
from unittest.mock import patch
import test_chairs
import desktop
import phone


JPEG=base64.b64decode('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCABIAGADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//Z')


class PhoneTransfer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(test_chairs.ChairHTTPS.doClassCleanups)
        test_chairs.ChairHTTPS.setUpClass()

    def setUp(self):
        self.host=test_chairs.ChairHTTPS()
        self.addCleanup(self.host.doCleanups)
        self.host.setUp()

    def post(self, code, expected=200, photo=JPEG):
        return self.host.fetch('/phone',expected,data=photo,headers={'Content-Type':'image/jpeg','X-Photo-Code':code})

    def test_from_local_admin_through_https_phone_to_same_session_only(self):
        h=self.host
        self.assertIn(b'X-Photo-Code',h.fetch('/phone'))
        h.fetch('/api/phone/start',401,data={})
        with desktop.serve(h.path,0,h.server.phone) as port:
            conn=HTTPConnection('127.0.0.1',port,timeout=5)
            try:
                conn.request('POST','/api/phone/start',b'{}',{'Content-Type':'application/json','Authorization':'Bearer '+h.owner})
                response=conn.getresponse()
                self.assertEqual(response.status,200)
                result=json.loads(response.read())
            finally:
                conn.close()
            self.assertEqual(result['url'],h.server.origin+'/phone')
            self.assertEqual(result['expires'],180)
            code=result['code']
            self.assertRegex(code,r'^[0-9]{8}$')
            path='/api/phone/'+code
            other=h.fetch('/api/login',data=dict(user='manager',password=h.password))['token']
            self.assertEqual(h.fetch(path,token=h.owner),{'status':'waiting'})
            self.post(code,400,b'not a photo')
            self.post(code)
            self.post(code,404)
            h.fetch(path,404,token=other)
            received=h.fetch(path,token=h.owner)
            self.assertEqual(base64.b64decode(received['image']),JPEG)
            h.fetch(path,404,token=h.owner)
            self.assertFalse(h.server.phone.pending)
            self.assertEqual(h.db.execute('SELECT COUNT(*) FROM files').fetchone()[0],0)

    def test_role_cancel_expire_limits(self):
        h=self.host
        h.fetch('/api/account',token=h.owner,data=dict(user='reception',password=h.password,role='reception',branch=1))
        front=h.fetch('/api/login',data=dict(user='reception',password=h.password))['token']
        h.fetch('/api/phone/start',403,token=front,data={})
        def start():
            return h.fetch('/api/phone/start',token=h.owner,data={})['code']
        code=start()
        h.fetch('/api/phone/'+code,token=h.owner,method='DELETE',headers={'Origin':h.server.origin})
        self.post(code,404)
        code=start()
        with patch.object(phone,'monotonic',return_value=phone.monotonic()+185):
            h.fetch('/api/phone/'+code,404,token=h.owner)
        self.post(code,404)
        for _ in range(8):
            self.post('00000000',404)
        self.post('00000000',429)
