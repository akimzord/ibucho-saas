from flask import Blueprint, redirect, url_for, current_app, render_template, jsonify, request
from flask_login import login_required, current_user
import requests
import logging
import os
from urllib.parse import urlsplit, urlunsplit

payments_bp = Blueprint('payments_bp', __name__)

def _customer_name_from_email(email: str) -> str:
    try:
        base = (email or '').split('@')[0]
        return base.replace('.', ' ').replace('_', ' ').title() or 'Cliente iBucho'
    except Exception:
        return 'Cliente iBucho'

def _sanitize_pagbank_base(base_url: str, force_sandbox: bool = False) -> str:
    raw = (base_url or '').strip()
    try:
        if force_sandbox:
            return 'https://sandbox.api.pagseguro.com'
        parts = urlsplit(raw)
        scheme = parts.scheme or 'https'
        netloc = parts.netloc or parts.path
        host = (netloc or '').lower()
        if 'sandbox' in host:
            netloc = 'sandbox.api.pagseguro.com'
        else:
            netloc = 'api.pagseguro.com'
        return urlunsplit((scheme, netloc, '', '', ''))
    except Exception:
        return 'https://api.pagseguro.com'

@payments_bp.route('/payments/pagbank/create-order', methods=['GET'], strict_slashes=False)
@login_required
def pagbank_create_order():
    base_cfg = current_app.config.get('PAGBANK_API_BASE') or 'https://sandbox.api.pagseguro.com'
    env_arg = (request.args.get('env') or '').lower().strip()
    sandbox_arg = (request.args.get('sandbox') or '').lower().strip()
    force_cfg = bool(current_app.config.get('PAGBANK_FORCE_SANDBOX', True))
    force_sandbox = force_cfg or env_arg == 'sandbox' or sandbox_arg in ('1', 'true', 'yes')
    base = _sanitize_pagbank_base(base_cfg, force_sandbox=force_sandbox)
    token = ''
    if force_sandbox:
        token = current_app.config.get('PAGBANK_SANDBOX_TOKEN') or current_app.config.get('PAGBANK_AUTH_TOKEN') or ''
    else:
        token = current_app.config.get('PAGBANK_PROD_TOKEN') or current_app.config.get('PAGBANK_AUTH_TOKEN') or ''
    token = (token or '').strip()
    if not token:
        logging.error("[PagBank] Token ausente ao criar ordem")
        return jsonify(error='PAGBANK_AUTH_TOKEN não configurado'), 400

    headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
        'X-Idempotency-Key': charge_ref
    }

    amount_value = 999
    reference_id = f'USER-{current_user.id}'
    charge_ref = f'CHARGE-{os.urandom(4).hex()}'

    payload = {
        'reference_id': reference_id,
        'customer': {
            'name': getattr(current_user, 'name', None) or _customer_name_from_email(current_user.email),
            'email': current_user.email
        },
        'items': [
            {
                'name': 'Plano Premium Mensal - iBucho',
                'quantity': 1,
                'unit_amount': amount_value
            }
        ],
        'charges': [
            {
                'reference_id': charge_ref,
                'description': 'Assinatura Plano Premium iBucho',
                'amount': {
                    'value': amount_value,
                    'currency': 'BRL'
                },
                'payment_method': {
                    'type': 'PIX'
                }
            }
        ]
    }

    try:
        masked = (token[:6] + '...' + token[-6:]) if len(token) > 12 else '(empty)'
        logging.info(f"[PagBank] Criando ordem base_raw={base_cfg} base_ok={base} endpoint=orders ref={reference_id} sandbox={force_sandbox} token={masked}")
        resp = requests.post(f'{base}/orders', json=payload, headers=headers, timeout=20)
        if resp.status_code == 403:
            logging.error(f"[PagBank] Ordem 403 allowlist: status={resp.status_code} body={resp.text} headers={dict(resp.headers)}")
            data = {}
            try:
                data = resp.json()
            except Exception:
                data = {}
            return jsonify(error='allowlist_access_required', status_code=resp.status_code, response=data), resp.status_code
        if resp.status_code not in (200, 201):
            logging.error(f"[PagBank] Falha ordem: status={resp.status_code} body={resp.text} headers={dict(resp.headers)}")
            # Tenta fallback automático para sandbox se não estiver forçando e base não for sandbox
            if not force_sandbox and 'sandbox' not in base:
                base_retry = _sanitize_pagbank_base('https://sandbox.api.pagseguro.com', force_sandbox=True)
                logging.info(f"[PagBank] Tentando ordem novamente em sandbox base_ok={base_retry} endpoint=orders ref={reference_id}")
                resp2 = requests.post(f'{base_retry}/orders', json=payload, headers=headers, timeout=20)
                if resp2.status_code in (200, 201):
                    data2 = resp2.json()
                    qr = None
                    try:
                        qr_list = data2.get('qr_code') or []
                        if isinstance(qr_list, list) and qr_list:
                            qr = qr_list[0]
                    except Exception:
                        qr = None
                    return render_template('payments/pagbank_pix.html', order=data2, qr=qr)
                logging.error(f"[PagBank] Falha ordem (sandbox fallback): status={resp2.status_code} body={resp2.text} headers={dict(resp2.headers)}")
                try:
                    data2 = resp2.json()
                except Exception:
                    data2 = {}
                return jsonify(error='Falha ao criar ordem (fallback sandbox)', status_code=resp2.status_code, response=data2), resp2.status_code
            data = {}
            try:
                data = resp.json()
            except Exception:
                data = {}
            return jsonify(error='Falha ao criar ordem no PagBank', status_code=resp.status_code, response=data), resp.status_code
        data = resp.json()
        qr = None
        try:
            qr_list = data.get('qr_code') or []
            if isinstance(qr_list, list) and qr_list:
                qr = qr_list[0]
        except Exception:
            qr = None
        return render_template('payments/pagbank_pix.html', order=data, qr=qr)
    except Exception as e:
        logging.error(f"[PagBank] Erro ao criar ordem: {e}", exc_info=True)
        return jsonify(error=str(e)), 500


@payments_bp.route('/payments/pagbank/create-checkout', methods=['GET'], strict_slashes=False)
@login_required
def pagbank_create_checkout():
    base_cfg = current_app.config.get('PAGBANK_API_BASE') or 'https://sandbox.api.pagseguro.com'
    env_arg = (request.args.get('env') or '').lower().strip()
    sandbox_arg = (request.args.get('sandbox') or '').lower().strip()
    force_cfg = bool(current_app.config.get('PAGBANK_FORCE_SANDBOX', True))
    force_sandbox = force_cfg or env_arg == 'sandbox' or sandbox_arg in ('1', 'true', 'yes')
    base = _sanitize_pagbank_base(base_cfg, force_sandbox=force_sandbox)
    token = ''
    if force_sandbox:
        token = current_app.config.get('PAGBANK_SANDBOX_TOKEN') or current_app.config.get('PAGBANK_AUTH_TOKEN') or ''
    else:
        token = current_app.config.get('PAGBANK_PROD_TOKEN') or current_app.config.get('PAGBANK_AUTH_TOKEN') or ''
    token = (token or '').strip()
    if not token:
        logging.error("[PagBank] Token ausente ao criar checkout")
        return jsonify(error='PAGBANK_AUTH_TOKEN não configurado'), 400

    headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
    }

    redirect_url = url_for('pages_bp.dashboard_page', _external=True)
    notification_url = url_for('webhooks_bp.pagbank_webhook', _external=True)

    payload = {
        'reference_id': f'USER-{current_user.id}',
        'customer': {
            'email': current_user.email
        },
        'items': [
            {
                'reference_id': 'PLAN_PREMIUM',
                'name': 'Plano Premium Mensal - iBucho',
                'quantity': 1,
                'unit_amount': 999
            }
        ],
        'notification_urls': [notification_url],
        'redirect_url': redirect_url
    }

    try:
        masked = (token[:6] + '...' + token[-6:]) if len(token) > 12 else '(empty)'
        logging.info(f"[PagBank] Criando checkout base_raw={base_cfg} base_ok={base} endpoint=checkouts ref=USER-{current_user.id} sandbox={force_sandbox} token={masked}")
        resp = requests.post(f'{base}/checkouts', json=payload, headers=headers, timeout=20)
        data = resp.json() if resp.ok else {}
        pay_link = data.get('payment_url')
        if not pay_link:
            links = data.get('links') or []
            pay_link = next((l.get('href') for l in links if str(l.get('rel', '')).upper() == 'PAY'), None)
        if pay_link:
            return redirect(pay_link)
        if resp.status_code == 403:
            logging.error(f"[PagBank] Checkout 403 allowlist: status={resp.status_code} body={resp.text} headers={dict(resp.headers)}")
            data = {}
            try:
                data = resp.json()
            except Exception:
                data = {}
            return jsonify(error='allowlist_access_required', status_code=resp.status_code, response=data), resp.status_code
        logging.error(f"[PagBank] Falha checkout: status={resp.status_code} body={resp.text} headers={dict(resp.headers)}")
        # Tenta fallback automático para sandbox se não estiver forçando e base não for sandbox
        if not force_sandbox and 'sandbox' not in base:
            base_retry = _sanitize_pagbank_base('https://sandbox.api.pagseguro.com', force_sandbox=True)
            logging.info(f"[PagBank] Tentando checkout novamente em sandbox base_ok={base_retry} endpoint=checkouts ref=USER-{current_user.id}")
            resp2 = requests.post(f'{base_retry}/checkouts', json=payload, headers=headers, timeout=20)
            data2 = resp2.json() if resp2.ok else {}
            pay_link2 = data2.get('payment_url')
            if not pay_link2:
                links2 = data2.get('links') or []
                pay_link2 = next((l.get('href') for l in links2 if str(l.get('rel', '')).upper() == 'PAY'), None)
            if pay_link2:
                return redirect(pay_link2)
            logging.error(f"[PagBank] Falha checkout (sandbox fallback): status={resp2.status_code} body={resp2.text} headers={dict(resp2.headers)}")
            return jsonify(error='Falha ao criar checkout (fallback sandbox)', status_code=resp2.status_code, response=data2), resp2.status_code
        return jsonify(error='Falha ao criar checkout', status_code=resp.status_code, response=data), resp.status_code
    except Exception as e:
        logging.error(f"[PagBank] Erro ao criar checkout: {e}", exc_info=True)
        return jsonify(error=str(e)), 500
