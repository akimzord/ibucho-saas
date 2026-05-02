from flask import Blueprint, request, jsonify, current_app, url_for
from datetime import datetime, timedelta, timezone
from sqlalchemy import func, and_
from models import db, Store, MenuItem, Order, Coupon, Customer, Category, DeliveryFee
import mercadopago
import base64
import json
import logging

store_bp = Blueprint('store_bp', __name__)

# Função auxiliar para validar e aplicar cupom
def validate_and_apply_coupon(store_id, coupon_code, order_total, customer_phone=None):
    """
    Valida e aplica um cupom de desconto
    Retorna: {valid: True, discount: float, coupon_id: int} ou None se inválido
    """
    if not coupon_code:
        return None
    
    coupon = Coupon.query.filter_by(
        store_id=store_id,
        code=coupon_code.strip().upper(),
        is_active=True
    ).first()
    
    if not coupon:
        return None
    
    # Verifica limite de uso
    if coupon.use_limit is not None and coupon.use_count >= coupon.use_limit:
        return None
    if coupon.customer_id:
        if not customer_phone:
            return None
        cust = Customer.query.filter_by(store_id=store_id, phone=str(customer_phone)).first()
        if not cust or cust.id != coupon.customer_id:
            return None
    
    # Calcula desconto
    if coupon.type == 'percent':
        discount = order_total * (coupon.value / 100)
    elif coupon.type == 'fixed':
        discount = min(coupon.value, order_total)  # Desconto fixo não pode ser maior que o total
    else:
        return None
    
    return {
        'valid': True,
        'discount': discount,
        'coupon_id': coupon.id,
        'coupon': coupon
    }

# Função auxiliar para criar ou atualizar cliente
def update_or_create_customer(store_id, customer_info):
    """
    Cria ou atualiza um cliente na tabela customers
    Retorna o objeto Customer
    """
    phone = customer_info.get('whatsapp') or customer_info.get('phone')
    if not phone:
        return None
    
    name = customer_info.get('name', '')
    neighborhood = customer_info.get('neighborhood') or customer_info.get('address', '')
    
    # Busca cliente existente
    customer = Customer.query.filter_by(store_id=store_id, phone=str(phone)).first()
    
    if customer:
        # Atualiza dados
        if name and name != 'N/A':
            customer.name = name
        if neighborhood:
            customer.last_neighborhood = neighborhood
        db.session.commit()
    else:
        # Cria novo cliente
        customer = Customer(
            store_id=store_id,
            phone=str(phone),
            name=name if name and name != 'N/A' else None,
            last_neighborhood=neighborhood if neighborhood else None
        )
        db.session.add(customer)
        db.session.commit()
    
    return customer

@store_bp.route('/store/<string:slug_loja>/menu', methods=['GET'], strict_slashes=False)
def get_store_menu(slug_loja):
    """Retorna todos os dados públicos do lojista (nome da loja, categorias, produtos)"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Busca todos os itens do cardápio (Fase 5 - categorias dinâmicas)
    menu_items = MenuItem.query.filter_by(store_id=store.id).all()
    
    # Busca todas as categorias da loja (incluindo padrão)
    all_categories = Category.query.filter_by(store_id=store.id).order_by(Category.display_order, Category.name).all()
    
    # Categorias padrão (usadas apenas para definir ícones quando existirem)
    default_categories_map = {
        'burgers': {'name': 'Hambúrgueres', 'icon': '🍔'},
        'extras': {'name': 'Complementos', 'icon': '🍟'},
        'drinks': {'name': 'Bebidas', 'icon': '🥤'}
    }
    
    # Cria dicionário de categorias do banco
    categories_dict = {cat.key: cat for cat in all_categories}
    categories_list = []
    menu_data = {}
    
    # Adiciona categorias existentes no banco (padrão e personalizadas)
    for cat in all_categories:
        categories_list.append({
            'key': cat.key,
            'name': cat.name,
            'icon': cat.icon or (default_categories_map.get(cat.key, {}).get('icon') or '📦')
        })
        menu_data[cat.key] = []
    
    # (Removido bloco de categorias personalizadas duplicado)
    
    # Organiza itens por categoria
    for item in menu_items:
        # Verifica se o item está disponível (estoque)
        is_available = True
        if item.stock_type == 'limited' and item.stock_qty <= 0:
            is_available = False
        elif item.stock_type == 'outofstock':
            is_available = False
        
        if item.category not in menu_data:
            menu_data[item.category] = []  # Cria categoria se não existir
        
        # Extrai promoção por item do marcador [PROMO:x] na descrição
        desc = item.description or ''
        promo_percent = 0.0
        import re
        m = re.search(r"\[PROMO:(\d{1,3})\]", desc)
        if m:
            try:
                promo_percent = float(m.group(1))
            except Exception:
                promo_percent = 0.0
            # Limpa marcador da descrição
            desc = re.sub(r"\s*\[PROMO:\d{1,3}\]\s*", "", desc).strip()
        
        menu_data[item.category].append({
            'id': item.id,
            'name': item.name,
            'description': desc,
            'price': float(item.price),
            'promo_percent': promo_percent,
            'available': is_available,
            'image_url': item.image_url or None
        })
    
    # Determina a public_key baseada no modo de operação
    mp_mode = store.mp_mode or 'test'
    mp_public_key = None
    mp_ready = False
    
    if store.mp_enabled:
        if mp_mode == 'test':
            mp_public_key = store.mp_test_public_key
            mp_ready = bool(store.mp_test_access_token)
        else:
            mp_public_key = store.mp_prod_public_key
            mp_ready = bool(store.mp_prod_access_token)
    
    # Calcula min_fee e max_fee das taxas de entrega (Fase 6)
    from models import DeliveryFee
    from sqlalchemy import func
    fee_stats = db.session.query(
        func.min(DeliveryFee.fee).label('min_fee'),
        func.max(DeliveryFee.fee).label('max_fee')
    ).filter_by(tenant_id=store.user_id).first()
    
    min_fee = float(fee_stats.min_fee) if fee_stats.min_fee is not None else None
    max_fee = float(fee_stats.max_fee) if fee_stats.max_fee is not None else None
    
    # Promoção global (se existir)
    promo = Coupon.query.filter_by(store_id=store.id, code='PROMO_GLOBAL', is_active=True).first()
    promotion_percent = float(promo.value) if promo and promo.type == 'percent' and promo.value and promo.value > 0 else 0.0

    return jsonify({
        'store': {
            'name': store.name,
            'slug': store.slug,
            'description': store.description or '',
            'logo_url': store.logo_url or None,
            'avg_delivery_time': store.avg_delivery_time or '',
            'opening_hours': store.opening_hours or '',
            'min_fee': min_fee,
            'max_fee': max_fee,
            'manual_pix_key': store.manual_pix_key or None,
            'is_open': bool(store.is_open),
            'promotion_percent': promotion_percent
        },
        'menu': menu_data,
        'categories': categories_list
    })

@store_bp.route('/store/<string:slug_loja>/order', methods=['POST'], strict_slashes=False)
def create_order(slug_loja):
    """Recebe o pedido do cliente e valida limites do plano"""
    try:
        store = Store.query.filter_by(slug=slug_loja).first()
        
        if not store:
            return jsonify(error="Loja não encontrada"), 404
        if not store.is_open:
            return jsonify(error="Loja fechada no momento"), 403
        
        data = request.json
        
        logging.info(f"[ORDER] Received order for store: {store.name}")
        
        # Validação de dados obrigatórios
        if not data or not data.get('customer_info') or not data.get('items'):
            logging.error("[ORDER] Missing required data")
            return jsonify(error="Dados incompletos"), 400
        
        customer_info = data.get('customer_info', {})
        if not customer_info.get('name') or not customer_info.get('whatsapp'):
            logging.error("[ORDER] Missing customer name or whatsapp")
            return jsonify(error="Nome e WhatsApp são obrigatórios"), 400
        
        payment_info = data.get('payment_info', {})
        if not payment_info.get('method'):
            logging.error("[ORDER] Missing payment method")
            return jsonify(error="Método de pagamento é obrigatório"), 400
        
        # Calcula o total do pedido
        total = 0.0
        items_info = []
        
        for item_data in data.get('items', []):
            menu_item = MenuItem.query.get(item_data.get('id'))
            if not menu_item or menu_item.store_id != store.id:
                continue
            
            quantity = int(item_data.get('quantity', 1))
            item_price = float(menu_item.price)
            # Promoção por item: marcador [PROMO:x] na descrição
            promo_percent = 0.0
            try:
                import re
                m = re.search(r"\[PROMO:(\d{1,3})\]", menu_item.description or '')
                if m:
                    promo_percent = float(m.group(1))
            except Exception:
                promo_percent = 0.0
            effective_price = item_price * (1 - (promo_percent / 100)) if promo_percent > 0 else item_price
            item_total = effective_price * quantity
            
            total += item_total
            
            items_info.append({
                'id': menu_item.id,
                'name': menu_item.name,
                'price': effective_price,
                'quantity': quantity,
                'subtotal': item_total,
                'observations': item_data.get('observations', '')
            })
        
        if not items_info:
            logging.error("[ORDER] No valid items")
            return jsonify(error="Nenhum item válido no pedido"), 400
        
        # Adiciona taxa de entrega
        delivery_fee = float(data.get('delivery_fee', 0))
        total += delivery_fee
        
        # Valida cupom
        coupon_code = data.get('coupon_code', '').strip().upper() if data.get('coupon_code') else None
        coupon_discount = 0.0
        coupon_obj = None
        
        if coupon_code:
            try:
                customer_phone = customer_info.get('whatsapp') or customer_info.get('phone')
                coupon_result = validate_and_apply_coupon(store.id, coupon_code, total, customer_phone)
                if coupon_result:
                    coupon_discount = coupon_result['discount']
                    coupon_obj = coupon_result['coupon']
                    total -= coupon_discount
                    if total < 0:
                        total = 0.0
                else:
                    return jsonify(error="Cupom inválido"), 400
            except Exception as e:
                logging.error(f"[ORDER] Coupon error: {str(e)}")
                return jsonify(error="Erro ao validar cupom"), 400
        
        # Determina status inicial
        payment_method = payment_info.get('method', '')
        # Padrão: aguardando pagamento para métodos offline (Dinheiro, Cartão na entrega, Pix manual)
        initial_status = 'Aguardando Pagamento'
        
        if 'Online' in payment_method or payment_method == 'PIX (Online)':
            initial_status = 'pending'
        
        try:
            customer_info_json = json.dumps(customer_info, ensure_ascii=False)
            payment_info_json = json.dumps(payment_info, ensure_ascii=False)
            items_info_json = json.dumps(items_info, ensure_ascii=False)
        except Exception as e:
            logging.error(f"[ORDER] JSON serialization error: {str(e)}")
            return jsonify(error="Erro ao processar dados do pedido"), 500
        
        # Cria o pedido
        new_order = Order(
            store_id=store.id,
            customer_info=customer_info_json,
            payment_info=payment_info_json,
            items_info=items_info_json,
            total=total,
            status=initial_status,
            created_at=datetime.utcnow(),
            coupon_code=coupon_code,
            coupon_discount=coupon_discount if coupon_discount > 0 else None
        )
        
        db.session.add(new_order)
        db.session.flush()
        
        logging.info(f"[ORDER] Order created with ID: {new_order.id}")
        
        # Atualiza cliente
        try:
            update_or_create_customer(store.id, customer_info)
        except Exception as e:
            logging.warning(f"[ORDER] Customer update failed: {str(e)}")
        
        # Incrementa cupom
        if coupon_obj:
            try:
                coupon_obj.use_count += 1
            except Exception as e:
                logging.warning(f"[ORDER] Coupon increment failed: {str(e)}")
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'order_id': new_order.id,
            'message': 'Pedido realizado com sucesso!',
            'discount': coupon_discount if coupon_discount > 0 else 0
        }), 201
        
    except Exception as e:
        db.session.rollback()
        logging.error(f"[ORDER] Error: {str(e)}")
        import traceback
        logging.error(traceback.format_exc())
        return jsonify(error=f"Erro ao processar pedido: {str(e)}"), 500

@store_bp.route('/store/<string:slug_loja>/create-payment', methods=['POST'], strict_slashes=False)
def create_payment(slug_loja):
    """Cria um pedido com status 'Aguardando Pagamento' e gera pagamento Pix no Mercado Pago"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    if not store.is_open:
        return jsonify(error="Loja fechada no momento"), 403
    
    # Verifica se o Mercado Pago está habilitado
    if not store.mp_enabled:
        return jsonify(error="Pagamento online não está disponível para esta loja"), 400
    
    # Busca credenciais baseadas no modo de operação
    mp_mode = store.mp_mode or 'test'
    access_token = None
    public_key = None
    
    if mp_mode == 'test':
        access_token = store.mp_test_access_token or current_app.config.get('MP_SANDBOX_ACCESS_TOKEN')
        public_key = store.mp_test_public_key or current_app.config.get('MP_SANDBOX_PUBLIC_KEY')
    else:
        access_token = store.mp_prod_access_token
        public_key = store.mp_prod_public_key
    
    if not access_token:
        logging.error(f"Credenciais do Mercado Pago não configuradas para modo '{mp_mode}'")
        return jsonify(error="Gateway de pagamento não configurado. Configure as credenciais do Mercado Pago no painel administrativo."), 500
    
    data = request.json
    
    # Validação de dados obrigatórios
    if not data or not data.get('customer_info') or not data.get('items'):
        return jsonify(error="Dados incompletos"), 400
    
    # Validação de limite de pedidos (REMOVIDO NA FASE 8)
    # if store.plan_type == 'free':
    #     pass # Limite removido para validação Beta
    
    # Calcula o total do pedido
    total = 0.0
    items_info = []
    
    for item_data in data.get('items', []):
        menu_item = MenuItem.query.get(item_data.get('id'))
        if not menu_item or menu_item.store_id != store.id:
            continue
        
        quantity = int(item_data.get('quantity', 1))
        item_price = float(menu_item.price)
        # Promoção por item: marcador [PROMO:x] na descrição
        promo_percent = 0.0
        try:
            import re
            m = re.search(r"\[PROMO:(\d{1,3})\]", menu_item.description or '')
            if m:
                promo_percent = float(m.group(1))
        except Exception:
            promo_percent = 0.0
        effective_price = item_price * (1 - (promo_percent / 100)) if promo_percent > 0 else item_price
        item_total = effective_price * quantity
        
        total += item_total
        
        items_info.append({
            'id': menu_item.id,
            'name': menu_item.name,
            'price': effective_price,
            'quantity': quantity,
            'subtotal': item_total,
            'observations': item_data.get('observations', '')
        })
    
    # Adiciona taxa de entrega se houver
    delivery_fee = float(data.get('delivery_fee', 0))
    total += delivery_fee
    
    # Valida e aplica cupom se fornecido (Fase 5)
    coupon_code = data.get('coupon_code', '').strip().upper() if data.get('coupon_code') else None
    coupon_discount = 0.0
    coupon_obj = None
    
    if coupon_code:
        customer_phone = data.get('customer_info', {}).get('whatsapp') or data.get('customer_info', {}).get('phone')
        coupon_result = validate_and_apply_coupon(store.id, coupon_code, total, customer_phone)
        if coupon_result:
            coupon_discount = coupon_result['discount']
            coupon_obj = coupon_result['coupon']
            total -= coupon_discount
            if total < 0:
                total = 0.0  # Total não pode ser negativo
        else:
            return jsonify(error="Cupom inválido ou esgotado"), 400
    
    try:
        # Valida campos obrigatórios do cliente
        customer_info = data.get('customer_info', {})
        customer_name = customer_info.get('name')
        if not customer_name:
            return jsonify(error="Nome do cliente é obrigatório"), 400
        
        # Valida total mínimo
        if total <= 0:
            return jsonify(error="O valor do pedido deve ser maior que zero"), 400
        
        # Cria o pedido com status "Aguardando Pagamento"
        new_order = Order(
            store_id=store.id,
            customer_info=customer_info,
            payment_info=data.get('payment_info', {}),
            items_info=items_info,
            total=total,
            status='Aguardando Pagamento',
            created_at=datetime.utcnow(),
            coupon_code=coupon_code if coupon_code else None,
            coupon_discount=coupon_discount if coupon_discount > 0 else None
        )
        
        db.session.add(new_order)
        db.session.flush()  # Para obter o ID do pedido
        
        # Cria ou atualiza cliente na tabela customers (Fase 5)
        update_or_create_customer(store.id, customer_info)
        
        # Cria o pagamento no Mercado Pago
        try:
            sdk = mercadopago.SDK(access_token)
            
            # Data de expiração: 30 minutos a partir de agora (formato ISO 8601: yyyy-MM-dd'T'HH:mm:ss.000Z)
            # Pega a hora atual em UTC com timezone
            agora_utc = datetime.now(timezone.utc)
            # Define a expiração (30 minutos)
            expiracao_utc = agora_utc + timedelta(minutes=30)
            # Formata para o padrão ISO 8601 com 'Z' e milissegundos (.000)
            # Formato: 2025-11-15T19:30:00.000Z
            date_of_expiration_str = expiracao_utc.strftime('%Y-%m-%dT%H:%M:%S.000Z')
            
            # Log da data formatada para debug
            logging.info(f"Data de expiração formatada: {date_of_expiration_str} (datetime original: {expiracao_utc}, modo: {mp_mode})")
            
            # Prepara dados do pagador
            customer_email = customer_info.get('email', 'cliente@exemplo.com')
            name_parts = customer_name.split()
            first_name = name_parts[0] if name_parts else 'Cliente'
            last_name = " ".join(name_parts[1:]) if len(name_parts) > 1 else ''
            
            # Constrói a URL do webhook dinamicamente baseada na requisição atual
            # Isso funciona tanto com ngrok quanto com domínios permanentes
            # PRIORIDADE: Verificar se há variável de ambiente ou configuração específica
            webhook_url = None
            
            # 1. Tenta usar variável de ambiente WEBHOOK_URL (prioridade máxima)
            import os
            env_webhook_url = os.environ.get('WEBHOOK_URL')
            if env_webhook_url:
                webhook_url = env_webhook_url.rstrip('/') + '/api/webhook/mercadopago'
                logging.info(f"🔗 [URL] Webhook URL da variável de ambiente WEBHOOK_URL: {webhook_url}")
            
            # 2. Se não houver variável de ambiente, detecta automaticamente ngrok ou usa request.host_url
            if not webhook_url:
                host = request.host
                host_url = request.host_url
                scheme = request.scheme
                
                # Detecta se está usando ngrok pelos domínios conhecidos
                is_ngrok = any(domain in host for domain in ['.ngrok-free.dev', '.ngrok.io', '.ngrok.app', '.ngrok-free.app'])
                
                # Verifica headers de proxy que podem indicar ngrok ou outro proxy reverso
                forwarded_host = request.headers.get('X-Forwarded-Host')
                forwarded_proto = request.headers.get('X-Forwarded-Proto')
                forwarded_for = request.headers.get('X-Forwarded-For')
                
                # Se detectar ngrok OU headers de proxy, força HTTPS e usa o host correto
                if is_ngrok or forwarded_host:
                    # Prioriza o host forwardado se existir (pode ser ngrok ou outro proxy)
                    if forwarded_host:
                        # Usa o host forwardado e força HTTPS se o proto for https
                        if forwarded_proto == 'https' or is_ngrok:
                            webhook_url = f"https://{forwarded_host}/api/webhook/mercadopago"
                        else:
                            webhook_url = f"{forwarded_proto or 'http'}://{forwarded_host}/api/webhook/mercadopago"
                        logging.info(f"🔗 [URL] Webhook URL detectada via X-Forwarded-Host (ngrok/proxy): {webhook_url}")
                    elif is_ngrok:
                        # É ngrok mas não tem forwarded_host, usa o host atual e força HTTPS
                        clean_host = host.split(':')[0]  # Remove porta se houver
                        webhook_url = f"https://{clean_host}/api/webhook/mercadopago"
                        logging.info(f"🔗 [URL] Webhook URL detectada como ngrok (forçando HTTPS): {webhook_url}")
                    else:
                        # Tem forwarded_host mas não é ngrok, usa normalmente
                        if forwarded_proto == 'https':
                            webhook_url = f"https://{forwarded_host}/api/webhook/mercadopago"
                        else:
                            webhook_url = f"http://{forwarded_host}/api/webhook/mercadopago"
                        logging.info(f"🔗 [URL] Webhook URL via X-Forwarded-Host: {webhook_url}")
                else:
                    # Não é ngrok e não tem headers de proxy, tenta url_for normalmente
                    try:
                        webhook_url = url_for('webhooks_bp.mercadopago_webhook', _external=True)
                        logging.info(f"🔗 [URL] Webhook URL gerada via url_for: {webhook_url}")
                    except Exception as url_for_error:
                        # Fallback: constrói manualmente usando request.host_url
                        webhook_url = host_url.rstrip('/') + '/api/webhook/mercadopago'
                        logging.warning(f"⚠️ [URL] url_for falhou, usando fallback. Erro: {str(url_for_error)}")
                        logging.info(f"🔗 [URL] Webhook URL gerada via fallback: {webhook_url}")
            
            # Log detalhado da URL e verificação se está acessível
            logging.info(f"📡 [DIAGNÓSTICO] ===== INFORMAÇÕES DO WEBHOOK =====")
            logging.info(f"📡 [DIAGNÓSTICO] URL final que será enviada ao MP: {webhook_url}")
            logging.info(f"📡 [DIAGNÓSTICO] request.host_url: {request.host_url}")
            logging.info(f"📡 [DIAGNÓSTICO] request.scheme: {request.scheme}")
            logging.info(f"📡 [DIAGNÓSTICO] request.host: {request.host}")
            logging.info(f"📡 [DIAGNÓSTICO] request.remote_addr: {request.remote_addr}")
            logging.info(f"📡 [DIAGNÓSTICO] X-Forwarded-Host: {request.headers.get('X-Forwarded-Host', 'N/A')}")
            logging.info(f"📡 [DIAGNÓSTICO] X-Forwarded-Proto: {request.headers.get('X-Forwarded-Proto', 'N/A')}")
            logging.info(f"📡 [DIAGNÓSTICO] X-Forwarded-For: {request.headers.get('X-Forwarded-For', 'N/A')}")
            
            # Verifica se a URL está usando HTTPS ou HTTP
            if webhook_url.startswith('https://'):
                logging.info(f"✅ [DIAGNÓSTICO] Webhook URL usa HTTPS (recomendado para MP)")
            elif webhook_url.startswith('http://'):
                logging.warning(f"⚠️ [DIAGNÓSTICO] Webhook URL usa HTTP (MP pode recusar ou causar problemas)")
            
            # Verifica se é localhost ou IP privado (não acessível pelo MP)
            if 'localhost' in webhook_url or '127.0.0.1' in webhook_url:
                logging.error(f"❌ [DIAGNÓSTICO] ERRO CRÍTICO: Webhook URL contém localhost/127.0.0.1")
                logging.error(f"❌ [DIAGNÓSTICO] Mercado Pago NÃO consegue acessar URLs locais!")
                logging.error(f"❌ [DIAGNÓSTICO] Configure variável de ambiente WEBHOOK_URL ou use ngrok/domínio público")
            
            # Verifica se detectou ngrok
            if '.ngrok' in webhook_url:
                logging.info(f"✅ [DIAGNÓSTICO] URL do webhook detectada como ngrok - HTTPS forçado")
            
            logging.info(f"📡 [DIAGNÓSTICO] =====================================")
            
            payment_data = {
                "transaction_amount": float(total),
                "description": f"Pedido #{new_order.id} - {store.name}",
                "payment_method_id": "pix",
                "payer": {
                    "email": customer_email,
                    "first_name": first_name,
                    "last_name": last_name
                },
                "date_of_expiration": date_of_expiration_str,
                "notification_url": webhook_url
            }
            
            # Log do payload completo (sem dados sensíveis) para debug
            logging.info(f"Tentando criar pagamento Pix para pedido #{new_order.id}, total: R$ {total:.2f}")
            logging.info(f"Data de expiração que será enviada: {payment_data.get('date_of_expiration')}")
            logging.info(f"Notification URL que será enviada ao MP: {payment_data.get('notification_url')}")
            # Cria uma cópia do payload sem dados sensíveis para log
            payload_log = {
                'transaction_amount': payment_data.get('transaction_amount'),
                'description': payment_data.get('description'),
                'payment_method_id': payment_data.get('payment_method_id'),
                'date_of_expiration': payment_data.get('date_of_expiration'),
                'notification_url': payment_data.get('notification_url'),
                'payer': {
                    'email': payment_data.get('payer', {}).get('email'),
                    'first_name': payment_data.get('payer', {}).get('first_name'),
                    'last_name': payment_data.get('payer', {}).get('last_name')
                }
            }
            logging.info(f"📦 [DIAGNÓSTICO] Payload completo (sem dados sensíveis): {payload_log}")
            
            # Verifica se notification_url está no payload ANTES de enviar
            if 'notification_url' in payment_data:
                logging.info(f"✅ [DIAGNÓSTICO] notification_url está presente no payload: {payment_data['notification_url']}")
            else:
                logging.error(f"❌ [DIAGNÓSTICO] ERRO CRÍTICO: notification_url NÃO está presente no payload!")
            
            logging.info(f"📤 [DIAGNÓSTICO] Enviando pagamento para Mercado Pago...")
            payment_response = sdk.payment().create(payment_data)
            
            # Log da resposta completa para debug
            response_status = payment_response.get('status')
            response_data = payment_response.get('response', {})
            logging.info(f"📥 [DIAGNÓSTICO] Resposta do Mercado Pago - Status HTTP: {response_status}")
            logging.info(f"📥 [DIAGNÓSTICO] Resposta do Mercado Pago - Status do pagamento: {response_data.get('status')}")
            logging.info(f"📥 [DIAGNÓSTICO] Resposta do Mercado Pago - Payment ID: {response_data.get('id')}")
            
            # Verifica se a resposta contém informações sobre o webhook
            if 'notification_url' in response_data:
                logging.info(f"📥 [DIAGNÓSTICO] Mercado Pago retornou notification_url: {response_data.get('notification_url')}")
            else:
                logging.warning(f"⚠️ [DIAGNÓSTICO] Mercado Pago não retornou notification_url na resposta")
            
            # Verifica se houve erro na criação do pagamento
            if payment_response.get("status") != 201:
                db.session.rollback()
                
                # Extrai detalhes do erro
                error_response = payment_response.get("response", {})
                error_message = error_response.get("message", "Erro desconhecido")
                error_cause = error_response.get("cause", [])
                error_status = payment_response.get("status", 500)
                
                # Log detalhado do erro
                logging.error(f"Erro ao criar pagamento no Mercado Pago - Status: {error_status}, Message: {error_message}, Cause: {error_cause}")
                
                # Trata especificamente erro de Pix não suportado em teste
                error_str = str(error_message).lower()
                if "pix" in error_str or "payment_method_id" in error_str or (isinstance(error_cause, list) and len(error_cause) > 0):
                    # Verifica se é erro relacionado ao método de pagamento
                    cause_str = str(error_cause).lower() if error_cause else ""
                    if "pix" in cause_str or "payment_method_id" in cause_str or "test" in error_str:
                        return jsonify(error="Pagamento via Pix não é suportado em ambiente de teste. Use credenciais de produção ou escolha outro método de pagamento."), 400
                
                # Extrai mensagem mais amigável
                user_message = error_message
                if isinstance(error_cause, list) and len(error_cause) > 0:
                    first_cause = error_cause[0]
                    if isinstance(first_cause, dict):
                        cause_description = first_cause.get("description", "")
                        cause_code = first_cause.get("code", "")
                        if cause_description:
                            user_message = f"{error_message}. Detalhes: {cause_description}"
                
                return jsonify(
                    error=f"Erro ao criar pagamento no Mercado Pago: {user_message}",
                    debug_info=current_app.config.get('DEBUG', False) and {
                        "status_code": error_status,
                        "full_message": error_message,
                        "cause": error_cause
                    } or None
                ), 500
            
            payment = payment_response.get("response", {})
            
            if not payment or "id" not in payment:
                db.session.rollback()
                logging.error(f"Resposta do Mercado Pago não contém dados válidos: {payment_response}")
                return jsonify(error="Resposta inválida do Mercado Pago. Tente novamente."), 500
            
            # Salva o ID do pagamento no pedido
            payment_id_mp = str(payment["id"])
            new_order.mp_payment_id = payment_id_mp
            
            # Incrementa use_count do cupom se foi aplicado (Fase 5)
            if coupon_obj:
                coupon_obj.use_count += 1
            
            db.session.commit()
            
            # Log crítico para debug com informações completas
            logging.info(f"✅✅✅ [DIAGNÓSTICO] ===== PAGAMENTO CRIADO COM SUCESSO =====")
            logging.info(f"✅ [DIAGNÓSTICO] Pedido ID: {new_order.id}")
            logging.info(f"✅ [DIAGNÓSTICO] MP Payment ID: {payment_id_mp}")
            logging.info(f"✅ [DIAGNÓSTICO] Status inicial: '{new_order.status}'")
            logging.info(f"✅ [DIAGNÓSTICO] Webhook URL enviada ao MP: {webhook_url}")
            logging.info(f"✅ [DIAGNÓSTICO] Modo MP: {mp_mode}")
            logging.info(f"✅✅✅ [DIAGNÓSTICO] =========================================")
            
            # Extrai os dados do Pix
            pix_data = None
            if "point_of_interaction" in payment and "transaction_data" in payment["point_of_interaction"]:
                transaction_data = payment["point_of_interaction"]["transaction_data"]
                pix_data = {
                    "qr_code_base64": transaction_data.get("qr_code_base64"),
                    "qr_code": transaction_data.get("qr_code")
                }
            else:
                logging.warning(f"Pagamento criado mas sem dados do Pix: {payment}")
            
            return jsonify({
                'success': True,
                'order_id': new_order.id,
                'payment_id': payment["id"],
                'status': payment.get("status", "pending"),
                'pix': pix_data,
                'message': 'Pedido criado. Aguardando pagamento.'
            }), 201
            
        except (mercadopago.exceptions.MPException, AttributeError) as mp_error:
            # AttributeError pode ocorrer se a estrutura de exceções for diferente
            db.session.rollback()
            logging.error(f"Exceção do Mercado Pago: {str(mp_error)}")
            return jsonify(error=f"Erro na integração com Mercado Pago: {str(mp_error)}"), 500
        
    except ValueError as ve:
        db.session.rollback()
        logging.error(f"Erro de validação: {str(ve)}")
        return jsonify(error=f"Dados inválidos: {str(ve)}"), 400
        
    except Exception as e:
        db.session.rollback()
        error_type = type(e).__name__
        error_message = str(e)
        logging.error(f"Erro inesperado ao processar pagamento: {error_type} - {error_message}", exc_info=True)
        
        # Mensagem mais amigável para o usuário
        user_message = "Erro ao processar pagamento. Tente novamente ou entre em contato com o suporte."
        
        # Em modo debug, inclui detalhes técnicos
        debug_info = None
        if current_app.config.get('DEBUG', False):
            debug_info = {
                "error_type": error_type,
                "error_message": error_message
            }
            user_message = f"Erro: {error_message}"
        
        return jsonify(
            error=user_message,
            debug_info=debug_info
        ), 500

@store_bp.route('/store/<string:slug_loja>/order-status/<int:order_id>', methods=['GET'], strict_slashes=False)
def get_order_status(slug_loja, order_id):
    """Retorna apenas o status do pedido para polling"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Força consulta direta ao banco sem cache (expira a sessão)
    db.session.expire_all()
    
    # Query direto do banco
    order = Order.query.filter_by(id=order_id, store_id=store.id).first()
    
    if not order:
        return jsonify(error="Pedido não encontrado"), 404
    
    # Log para debug (apenas em desenvolvimento)
    logging.debug(f"GET /order-status/{order_id} - Status retornado: '{order.status}'")
    
    return jsonify({
        'order_id': order.id,
        'status': order.status
    })

@store_bp.route('/store/<string:slug_loja>/delivery-fees', methods=['GET'], strict_slashes=False)
def get_store_delivery_fees(slug_loja):
    """Retorna lista pública de taxas de entrega da loja"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    try:
        fees = DeliveryFee.query.filter_by(tenant_id=store.user_id).order_by(DeliveryFee.city, DeliveryFee.neighborhood).all()
        
        fees_list = []
        for fee in fees:
            fees_list.append({
                'city': fee.city,
                'neighborhood': fee.neighborhood,
                'fee': float(fee.fee)
            })
        
        return jsonify(fees_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar taxas: {str(e)}"), 500

@store_bp.route('/store/<string:slug_loja>/validate-coupon', methods=['GET'], strict_slashes=False)
def validate_coupon(slug_loja):
    """Valida um cupom de desconto (endpoint público para checkout)"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    code = request.args.get('code', '').strip().upper()
    
    if not code:
        return jsonify(error="Código do cupom não fornecido"), 400
    
    try:
        coupon = Coupon.query.filter_by(store_id=store.id, code=code, is_active=True).first()
        
        if not coupon:
            return jsonify(error="Cupom não encontrado ou inativo"), 404
        
        # Verifica limite de uso
        if coupon.use_limit is not None and coupon.use_count >= coupon.use_limit:
            return jsonify(error="Cupom esgotado"), 404
        
        return jsonify({
            'type': coupon.type,
            'value': float(coupon.value)
        })
        
    except Exception as e:
        return jsonify(error=f"Erro ao validar cupom: {str(e)}"), 500
