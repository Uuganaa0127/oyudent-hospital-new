"""Hospital B2C fiscal adapter. Only receipt preparation works offline.

The two registry requests contain no patient or merchant data. The approved
issuer is the branch's locally installed PosAPI. Never flush its whole backlog.
"""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from http.client import HTTPConnection, HTTPSConnection, HTTPException
import json
import re
from threading import Lock
import time

REGISTRY = 'api.ebarimt.mn'
PRODUCTS = '/api/receipt/receipt/getProductTaxCode'
DISTRICTS = '/api/info/check/getBranchInfo'
METHODS = {'Cash': 'CASH', 'Card': 'PAYMENT_CARD', 'Bank transfer': 'BANK_TRANSFER'}
TYPES = {'VAT_ABLE': 'VAT_ABLE', 'VAT_FREE': 'VAT_FREE', 'VAT_NOT_PAYER': 'NOT_VAT'}
_cache = {}
_lock = Lock()


def _json(connection, path, payload=None):
    try:
        raw = None if payload is None else json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
        connection.request('GET' if raw is None else 'POST', path, raw,
                           {'Content-Type': 'application/json', 'Accept': 'application/json'})
        response = connection.getresponse()
        if not 200 <= response.status < 300:
            raise ValueError('Cannot confirm the service response.')
        limit = 4_000_000 if raw is None else 128_000
        data = response.read(limit + 1)
        if len(data) > limit:
            raise ValueError('Invalid response size.')
        result = json.loads(data.decode('utf-8-sig'))
        if not isinstance(result, dict):
            raise ValueError('Invalid service response.')
        return result
    except (OSError, HTTPException, RecursionError, ValueError, OverflowError):
        raise ValueError('Cannot confirm the service response.') from None
    finally:
        connection.close()


def _digits(value, pattern):
    return isinstance(value, (str, int)) and re.fullmatch(pattern, str(value)) is not None


def _registry(path):
    if path not in (PRODUCTS, DISTRICTS):
        raise ValueError('Unsupported lookup.')
    today = date.today()
    with _lock:
        cached = _cache.get(path)
        if cached and cached[0] == today and time.monotonic() < cached[1]:
            return cached[2]
    result = _json(HTTPSConnection(REGISTRY, timeout=3), path)
    if str(result.get('status')) != '200':
        raise ValueError('Registry unavailable.')
    entries = result.get('data')
    if isinstance(entries, dict):
        entries = [entries]
    if not isinstance(entries, list):
        raise ValueError('Invalid list.')
    rows = []
    for item in entries:
        if not isinstance(item, dict):
            continue
        if path == PRODUCTS:
            code, name = item.get('taxProductCode'), item.get('taxProductName')
            kind = item.get('taxTypeName')
            if kind not in ('VAT_FREE', 'NOT_VAT', 'VAT_ZERO') or not _digits(code, r'[0-9]{1,12}'):
                continue
            try:
                start, end = item.get('startDate'), item.get('endDate')
                if (start and date.fromisoformat(str(start)[:10]) > today or
                        end and date.fromisoformat(str(end)[:10]) < today):
                    continue
            except ValueError:
                continue
            row = dict(code=str(code), type=kind)
        else:
            main = str(item.get('branchCode', ''))
            sub = str(item.get('subBranchCode', ''))
            if _digits(sub, r'[0-9]{4}'):
                code = sub
            elif _digits(main, r'[0-9]{1,2}') and _digits(sub, r'[0-9]{1,2}'):
                code = main.zfill(2) + sub.zfill(2)
            else:
                continue
            name = ' · '.join(v for v in (item.get('branchName'), item.get('subBranchName')) if isinstance(v, str))
            row = dict(code=code)
        if isinstance(name, str) and name.strip():
            rows.append(dict(row, name=name.strip()[:240]))
    if not rows:
        raise ValueError('No active registry records.')
    with _lock:
        _cache[path] = (today, time.monotonic()+1800, rows)
    return rows


def lookup():
    result = {'codes': [], 'districts': []}
    for path, name in [(PRODUCTS, 'codes'), (DISTRICTS, 'districts')]:
        try:
            result[name] = _registry(path)
        except ValueError:
            result['error'] = 'Some official lists are unavailable. Check your connection and retry.'
    return result


def merchant_tin(registration):
    """Only a business registration number, on an explicit administrator request."""
    if not isinstance(registration, str) or not _digits(registration, r'[0-9]{7}'):
        raise ValueError('Use the seven-digit business registration number.')
    result = _json(HTTPSConnection(REGISTRY, timeout=4),
                   '/api/info/check/getTinInfo?regNo=' + registration)
    tin = result.get('data')
    if str(result.get('status')) != '200' or not _digits(tin, r'(?:[0-9]{11}|[0-9]{14})'):
        raise ValueError('No confirmed business TIN returned.')
    return {'tin': str(tin)}


def build(settings, invoice, payments, tax_type):
    """One approved service group per invoice. Never infer a category from notes."""
    if not settings.get('verified') or not _digits(settings.get('classificationCode'), r'[0-9]{7}'):
        raise ValueError('Verify the service code first.')
    tax = TYPES.get(tax_type)
    if not tax or (tax == 'VAT_ABLE' and not settings.get('vatRegistered')):
        raise ValueError('Review the VAT registration and treatment.')
    code = settings.get('taxProductCode', '') if tax != 'VAT_ABLE' else ''
    if tax != 'VAT_ABLE' and not _digits(code, r'[0-9]{1,12}'):
        raise ValueError('Select the correct official tax product code first.')
    gross = invoice['amount']
    if type(gross) is not int or gross <= 0:
        raise ValueError('Check the final invoice amount.')
    vat = (Decimal(gross) / Decimal(11)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP) if tax == 'VAT_ABLE' else Decimal(0)
    # Invoice amounts are whole MNT. Keep VAT accurate to two decimal places.
    totals = dict(totalAmount=gross, totalVat=float(vat), totalCityTax=0)
    split = {}
    for p in payments:
        method = METHODS.get(p['method'])
        if not method or p['invoice'] != invoice['id'] or type(p['amount']) is not int or p['amount'] <= 0:
            raise ValueError('Use reconciled cash, card or bank payments for this invoice.')
        split[method] = split.get(method, 0) + p['amount']
    if sum(split.values()) != gross:
        raise ValueError('The payment total must match the invoice.')
    item = dict(totals, name='Эмнэлгийн үйлчилгээ', barCodeType='UNDEFINED', barCode='',
                classificationCode=settings['classificationCode'], measureUnit='үйлчилгээ',
                qty=1, unitPrice=gross)
    if code:
        item['taxProductCode'] = code
    receipt = dict(totals, merchantTin=settings['merchantTin'], taxType=tax, items=[item])
    return dict(totals, type='B2C_RECEIPT', merchantTin=settings['merchantTin'],
                posNo=settings['posNo'], branchNo=settings['branchNo'],
                districtCode=settings['districtCode'], receipts=[receipt],
                payments=[dict(code=k, status='PAID', paidAmount=v) for k, v in sorted(split.items())])


def _local(settings, path, payload=None):
    port = settings.get('posPort', 7080)
    if type(port) is not int or not 1024 <= port <= 65535 or port in (8791, 8795):
        raise ValueError('Check the local PosAPI port.')
    return _json(HTTPConnection('127.0.0.1', port, timeout=6 if payload else 2), path, payload)


def info(settings):
    try:
        status = _local(settings, '/rest/info')
    except ValueError:
        return dict(connected=False, message='No PosAPI reply. Verify the registered service and port on the main PC.')
    merchants = status.get('merchants')
    tin = settings.get('merchantTin')
    linked = isinstance(merchants, list) and any(isinstance(m, dict) and
             str(m.get('tin', m.get('merchantTin', ''))) == tin for m in merchants)
    if not linked or str(status.get('posNo', '')) != settings.get('posNo'):
        return dict(connected=False, message='PosAPI did not confirm the configured merchant and POS number.')
    return dict(connected=True, message='Local PosAPI confirms this merchant and POS number.')


def preflight(settings, payload):
    if not settings.get('verified') or not info(settings)['connected']:
        raise ValueError('Unverified merchant.')
    if any(payload[k] != settings[k] for k in ('merchantTin', 'branchNo', 'posNo', 'districtCode')):
        raise ValueError('The issuer has changed.')
    receipt = payload['receipts'][0]
    item = receipt['items'][0]
    if item['classificationCode'] != settings['classificationCode']:
        raise ValueError('The classification has changed.')
    if receipt['taxType'] != 'VAT_ABLE':
        if not any(row['type'] == receipt['taxType'] and row['code'] == item.get('taxProductCode')
                   for row in _registry(PRODUCTS)):
            raise ValueError('The current official list did not confirm this tax code.')


def submit(settings, payload):
    """Single call after durable reservation. Never retry an uncertain response."""
    result = _local(settings, '/rest/receipt', payload)
    if result.get('status') != 'SUCCESS' or not _digits(result.get('id'), r'[0-9]{33}'):
        raise ValueError('Issuance unconfirmed.')
    return dict(id=str(result['id']), date=result.get('date') or '',
                qrData=result.get('qrData') or '', lottery=result.get('lottery') or '')
