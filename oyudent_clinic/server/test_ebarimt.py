"""No live taxpayer lookups or submissions. Exercise the actual HTTP adapter locally."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import sys
from threading import Thread
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import ebarimt as e


class Adapter(unittest.TestCase):
    def setUp(self):
        e._cache.clear()
        self.addCleanup(e._cache.clear)
        self.config = dict(merchantTin='00000000000', branchNo='001', posNo='0042',
                           districtCode='1111', classificationCode='0000001', taxProductCode='802',
                           verified=True, vatRegistered=True)
        self.sale = dict(amount=110000, id=2, patient='Private', description='medical notes')
        self.paid = [dict(method='Cash', amount=40000, invoice=2, reference='private info'),
                     dict(method='Bank transfer', amount=70000, invoice=2)]

    def receipt(self, kind='VAT_ABLE'):
        return e.build(self.config, self.sale, self.paid, kind)

    @patch.object(e, 'HTTPSConnection')
    @patch.object(e, '_json')
    def test_tin_lookup_accepts_business_numbers_only(self, http, connect):
        for bad in ('123456', '1234567&x=8', 'UM12345678', None):
            with self.assertRaises(ValueError):
                e.merchant_tin(bad)
        http.assert_not_called()
        http.return_value = dict(status=200,data=10000000001)
        self.assertEqual(e.merchant_tin('0123456'),{'tin':'10000000001'})
        self.assertEqual(http.call_args.args[1], '/api/info/check/getTinInfo?regNo=0123456')
        self.assertEqual(connect.call_args.args[0], 'api.ebarimt.mn')

    def test_inclusive_and_exempt(self):
        bill = self.receipt()
        self.assertEqual((bill['totalAmount'],bill['totalVat']),(110000,10000))
        self.assertEqual([p['paidAmount'] for p in bill['payments']], [70000,40000])
        self.assertNotIn('taxProductCode', bill['receipts'][0]['items'][0])
        for field in ('medical notes','Private','private info','patient'):
            self.assertNotIn(field, json.dumps(bill))
        self.sale['amount'] += 1
        self.paid[0]['amount'] += 1
        self.assertEqual(self.receipt()['totalVat'],10000.09)
        self.assertEqual(self.receipt('VAT_FREE')['totalVat'],0)
        self.assertEqual(self.receipt('VAT_NOT_PAYER')['receipts'][0]['taxType'],'NOT_VAT')
        self.config.update(vatRegistered=False,taxProductCode='')
        for kind in ('VAT_ABLE','VAT_FREE','VAT_NOT_PAYER','VAT_ZERO'):
            with self.assertRaises(ValueError):
                self.receipt(kind)

    def test_unsupported_or_unreconciled_payments(self):
        self.paid[0]['amount'] -= 1
        with self.assertRaises(ValueError):
            self.receipt()
        self.paid[0].update(amount=40000,method='Other')
        with self.assertRaises(ValueError):
            self.receipt()
        self.paid[0].update(method='Card',invoice=55)
        with self.assertRaises(ValueError):
            self.receipt()

    @patch.object(e,'HTTPSConnection')
    @patch.object(e,'_json')
    def test_registry_active_only_and_expiry(self,read,connect):
        row = dict(taxProductCode='802', taxProductName='Test',taxTypeName='VAT_FREE')
        read.side_effect = [
            dict(status=200,data=[row,dict(row,endDate='2001-01-01'),dict(row,startDate='2099-01-01'),
                                  dict(row,taxProductCode='BAD'),dict(row,taxTypeName='Unrelated')]),
            dict(status=200,data=[dict(branchCode='01',subBranchCode='22',branchName='City',subBranchName='Test')])]
        response = e.lookup()
        self.assertEqual(response['codes'],[dict(code='802',name='Test',type='VAT_FREE')])
        self.assertEqual(response['districts'][0]['code'],'0122')
        self.assertEqual(e.lookup(),response)
        self.assertEqual(read.call_count,2)
        self.assertTrue(all(c.args[0]=='api.ebarimt.mn' for c in connect.call_args_list))
        self.assertEqual([c.args[1] for c in read.call_args_list],[e.PRODUCTS,e.DISTRICTS])
        with patch.object(e,'info',return_value={'connected':True}):
            e.preflight(self.config,self.receipt('VAT_FREE'))
            with self.assertRaises(ValueError):
                e.preflight(self.config,self.receipt('VAT_NOT_PAYER'))

    def test_posapi_round_trip_against_isolated_loopback_fixture(self):
        calls = []
        class TestPOS(BaseHTTPRequestHandler):
            def log_message(self,*args):
                pass
            def answer(self,obj):
                raw=json.dumps(obj).encode()
                self.send_response(200)
                self.send_header('Content-Length',str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            def do_GET(self):
                calls.append(self.path)
                self.answer({'posNo':'0042','merchants':[{'tin':'00000000000'}]})
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                calls.append((self.path,body))
                self.answer({'status':'SUCCESS','id':'1'*33,'qrData':'DEMO','lottery':'DEMO','date':'2027-01-01'})
        with HTTPServer(('127.0.0.1',0),TestPOS) as local:
            self.config['posPort']=local.server_port
            worker=Thread(target=local.serve_forever,args=(0.02,),daemon=True)
            worker.start()
            try:
                bill=self.receipt()
                self.assertFalse(e.info(dict(self.config,merchantTin='10000000001'))['connected'])
                e.preflight(self.config,bill)
                self.assertEqual(e.submit(self.config,bill)['id'],'1'*33)
                self.assertEqual(calls,['/rest/info','/rest/info',('/rest/receipt',bill)])
            finally:
                local.shutdown()
                worker.join(2)

    def test_reject_inconclusive_replies(self):
        for r in ({'id':'1'*33},{'status':'SUCCESS'}, {'status':'SUCCESS','id':'fake'}):
            with patch.object(e,'_local',return_value=r) as pos:
                with self.assertRaises(ValueError):
                    e.submit(self.config,self.receipt())
                pos.assert_called_once()
        for port in (80,8795,'8080'):
            self.assertFalse(e.info(dict(self.config,posPort=port))['connected'])


if __name__ == '__main__':
    unittest.main()
