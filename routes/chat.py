from flask import Blueprint, request, jsonify
from models import db, Store, MenuItem, Order, Customer, Coupon
from datetime import datetime

chat_bp = Blueprint('chat_bp', __name__)

# Função auxiliar para validar e aplicar cupom (mesma lógica do store.py)
def validate_and_apply_coupon(store_id, coupon_code, order_total, customer_phone=None):
    """Valida e aplica um cupom de desconto"""
    if not coupon_code:
        return None
    
    coupon = Coupon.query.filter_by(
        store_id=store_id,
        code=coupon_code.strip().upper(),
        is_active=True
    ).first()
    
    if not coupon:
        return None
    
    if coupon.use_limit is not None and coupon.use_count >= coupon.use_limit:
        return None
    if coupon.customer_id:
        if not customer_phone:
            return None
        cust = Customer.query.filter_by(store_id=store_id, phone=str(customer_phone)).first()
        if not cust or cust.id != coupon.customer_id:
            return None
    
    if coupon.type == 'percent':
        discount = order_total * (coupon.value / 100)
    elif coupon.type == 'fixed':
        discount = min(coupon.value, order_total)
    else:
        return None
    
    return {
        'valid': True,
        'discount': discount,
        'coupon_id': coupon.id,
        'coupon': coupon
    }

# Função auxiliar para criar ou atualizar cliente (mesma lógica do store.py)
def update_or_create_customer(store_id, customer_info):
    """Cria ou atualiza um cliente na tabela customers"""
    phone = customer_info.get('whatsapp') or customer_info.get('phone')
    if not phone:
        return None
    
    name = customer_info.get('name', '')
    neighborhood = customer_info.get('neighborhood') or customer_info.get('address', '')
    
    customer = Customer.query.filter_by(store_id=store_id, phone=str(phone)).first()
    
    if customer:
        if name and name != 'N/A':
            customer.name = name
        if neighborhood:
            customer.last_neighborhood = neighborhood
        db.session.commit()
    else:
        customer = Customer(
            store_id=store_id,
            phone=str(phone),
            name=name if name and name != 'N/A' else None,
            last_neighborhood=neighborhood if neighborhood else None
        )
        db.session.add(customer)
        db.session.commit()
    
    return customer

@chat_bp.route('/store/<slug>', methods=['GET'])
def get_store_data(slug):
    store = Store.query.filter_by(slug=slug).first_or_404()
    
    store_data = {
        'name': store.name,
        'whatsappNumber': store.whatsapp_number,
        'plan': store.plan_type # Envia o plano para o chat (para mostrar "Powered by")
    }
    
    # Serializa o cardápio
    menu_data = {'burgers': [], 'extras': [], 'drinks': []}
    items = MenuItem.query.filter_by(store_id=store.id).all()
    for item in items:
        # Só envia itens que não estejam 'outofstock'
        if item.stock_type != 'outofstock':
            menu_data[item.category].append({
                'id': item.id,
                'name': item.name,
                'description': item.description,
                'price': item.price,
                'stockType': item.stock_type,
                'stockQty': item.stock_qty
            })
            
    return jsonify(store=store_data, menu=menu_data)

@chat_bp.route('/order', methods=['POST'])
def submit_order():
    data = request.json
    store = Store.query.filter_by(slug=data.get('storeSlug')).first_or_404()
    
    # --- FASE 8: PEDIDOS ILIMITADOS PARA TODOS OS PLANOS ---
    # Removido o limite de pedidos para o Plano Grátis
    # Agora todos os planos (Free e Premium) têm pedidos ilimitados

    customer_info = data.get('customer')
    payment_info = data.get('payment')
    items_info = data.get('items')
    total = float(data.get('total', 0))
    
    # Valida e aplica cupom se fornecido (Fase 5)
    coupon_code = data.get('coupon_code', '').strip().upper() if data.get('coupon_code') else None
    coupon_discount = 0.0
    coupon_obj = None
    
    if coupon_code:
        cust_phone = customer_info.get('whatsapp') or customer_info.get('phone') if isinstance(customer_info, dict) else None
        coupon_result = validate_and_apply_coupon(store.id, coupon_code, total, cust_phone)
        if coupon_result:
            coupon_discount = coupon_result['discount']
            coupon_obj = coupon_result['coupon']
            total -= coupon_discount
            if total < 0:
                total = 0.0
        else:
            return jsonify(success=False, message="Cupom inválido ou esgotado"), 400

    try:
        # Inicia uma transação
        with db.session.begin_nested():
            # 1. Itera sobre os itens do pedido
            for item_pedido in items_info:
                # Encontra o item correspondente no DB
                item_db = db.session.get(MenuItem, item_pedido['id']) # Forma moderna
                
                # Checa se o item existe e é da loja certa
                if not item_db or item_db.store_id != store.id:
                    raise Exception(f"Item {item_pedido['name']} não encontrado.")
                
                # Se for estoque limitado, reduz
                if item_db.stock_type == 'limited':
                    if item_db.stock_qty < item_pedido['qty']:
                        raise Exception(f"Estoque insuficiente para {item_pedido['name']}.")
                    
                    item_db.stock_qty -= item_pedido['qty']
                    
                    # Se zerar, marca como 'outofstock'
                    if item_db.stock_qty == 0:
                        item_db.stock_type = 'outofstock'
            
            # 2. Cria o registro do Pedido no DB
            new_order = Order(
                store_id=store.id,
                customer_info=customer_info,
                payment_info=payment_info,
                items_info=items_info,
                total=total,
                status='pending', # Status inicial é 'pending' (pendente/recebido)
                coupon_code=coupon_code if coupon_code else None,
                coupon_discount=coupon_discount if coupon_discount > 0 else None
            )
            db.session.add(new_order)
            
            # Incrementa use_count do cupom se foi aplicado (Fase 5)
            if coupon_obj:
                coupon_obj.use_count += 1
        
        # 3. Se tudo deu certo, commita a transação
        db.session.commit()
        
        # 4. Cria ou atualiza cliente na tabela customers (Fase 5)
        update_or_create_customer(store.id, customer_info)
        
        return jsonify(success=True, message="Pedido salvo e estoque atualizado.")

    except Exception as e:
        # Se algo falhou (ex: falta de estoque), desfaz tudo
        db.session.rollback()
        return jsonify(success=False, message=str(e)), 400

