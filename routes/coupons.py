from flask import Blueprint, request, jsonify
from flask_login import login_required, current_user
from models import db, Coupon, Customer
from datetime import datetime
from sqlalchemy.exc import IntegrityError

coupons_bp = Blueprint('coupons_bp', __name__)

@coupons_bp.route('/coupons', methods=['POST'], strict_slashes=False)
@login_required
def create_coupon():
    """Cria um novo cupom"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Proteção: Apenas usuários premium podem criar cupons
    if store.plan_type != 'premium':
        return jsonify(error="Recurso exclusivo do Plano Premium"), 403
    
    data = request.json
    
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    code = data.get('code', '').strip().upper()
    coupon_type = data.get('type', '').strip().lower()
    value = data.get('value')
    use_limit = data.get('use_limit')
    
    # Validações
    if not code:
        return jsonify(error="Código do cupom é obrigatório"), 400
    
    if coupon_type not in ['percent', 'fixed']:
        return jsonify(error="Tipo inválido. Deve ser 'percent' ou 'fixed'"), 400
    
    if value is None or value <= 0:
        return jsonify(error="Valor deve ser maior que zero"), 400
    
    if coupon_type == 'percent' and value > 100:
        return jsonify(error="Porcentagem não pode ser maior que 100%"), 400
    
    # Verifica se código já existe para essa loja
    existing_coupon = Coupon.query.filter_by(store_id=store.id, code=code).first()
    if existing_coupon:
        return jsonify(error=f"Cupom com código '{code}' já existe"), 400
    
    try:
        new_coupon = Coupon(
            store_id=store.id,
            code=code,
            type=coupon_type,
            value=float(value),
            use_limit=int(use_limit) if use_limit else None,
            use_count=0,
            is_active=True
        )
        
        db.session.add(new_coupon)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Cupom criado com sucesso',
            'coupon': {
                'id': new_coupon.id,
                'code': new_coupon.code,
                'type': new_coupon.type,
                'value': new_coupon.value,
                'use_limit': new_coupon.use_limit,
                'use_count': new_coupon.use_count,
                'is_active': new_coupon.is_active
            }
        }), 201
        
    except IntegrityError:
        db.session.rollback()
        return jsonify(error=f"Cupom com código '{code}' já existe"), 400
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao criar cupom: {str(e)}"), 500

@coupons_bp.route('/coupons/rescue', methods=['POST'], strict_slashes=False)
@login_required
def create_rescue_coupon():
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    if store.plan_type != 'premium':
        return jsonify(error="Recurso exclusivo do Plano Premium"), 403
    data = request.json or {}
    customer_id = data.get('customer_id')
    if not customer_id:
        return jsonify(error="customer_id obrigatório"), 400
    customer = Customer.query.filter_by(id=customer_id, store_id=store.id).first()
    if not customer:
        return jsonify(error="Cliente não encontrado"), 404
    try:
        import secrets
        code = f"RESGATE-{secrets.token_hex(3).upper()}"
        new_coupon = Coupon(
            store_id=store.id,
            code=code,
            type='percent',
            value=10.0,
            use_limit=1,
            use_count=0,
            is_active=True,
            customer_id=customer.id
        )
        db.session.add(new_coupon)
        db.session.commit()
        return jsonify({
            'success': True,
            'coupon': {
                'id': new_coupon.id,
                'code': new_coupon.code,
                'type': new_coupon.type,
                'value': new_coupon.value,
                'use_limit': new_coupon.use_limit,
                'use_count': new_coupon.use_count,
                'is_active': new_coupon.is_active,
                'customer_id': new_coupon.customer_id
            }
        }), 201
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao criar cupom de resgate: {str(e)}"), 500

@coupons_bp.route('/coupons', methods=['GET'], strict_slashes=False)
@login_required
def get_coupons():
    """Retorna lista de cupons da loja"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Proteção: Apenas usuários premium podem ver cupons
    if store.plan_type != 'premium':
        return jsonify(error="Recurso exclusivo do Plano Premium"), 403
    
    try:
        coupons = Coupon.query.filter_by(store_id=store.id).order_by(Coupon.created_at.desc()).all()
        
        coupons_list = []
        for coupon in coupons:
            coupons_list.append({
                'id': coupon.id,
                'code': coupon.code,
                'type': coupon.type,
                'value': coupon.value,
                'use_limit': coupon.use_limit,
                'use_count': coupon.use_count,
                'is_active': coupon.is_active,
                'created_at': coupon.created_at.strftime('%d/%m/%Y %H:%M') if coupon.created_at else None
            })
        
        return jsonify(coupons_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar cupons: {str(e)}"), 500

@coupons_bp.route('/coupons/<int:coupon_id>', methods=['PATCH'], strict_slashes=False)
@login_required
def update_coupon_status(coupon_id):
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    if store.plan_type != 'premium':
        return jsonify(error="Recurso exclusivo do Plano Premium"), 403
    data = request.json
    if not data or 'is_active' not in data:
        return jsonify(error="Dados não fornecidos"), 400
    try:
        coupon = Coupon.query.filter_by(id=coupon_id, store_id=store.id).first()
        if not coupon:
            return jsonify(error="Cupom não encontrado"), 404
        coupon.is_active = bool(data['is_active'])
        db.session.commit()
        return jsonify({
            'success': True,
            'message': 'Status do cupom atualizado',
            'coupon': {
                'id': coupon.id,
                'code': coupon.code,
                'is_active': coupon.is_active
            }
        })
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao atualizar cupom: {str(e)}"), 500

@coupons_bp.route('/coupons/<int:coupon_id>', methods=['DELETE'], strict_slashes=False)
@login_required
def delete_coupon(coupon_id):
    """Deleta um cupom"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Proteção: Apenas usuários premium podem deletar cupons
    if store.plan_type != 'premium':
        return jsonify(error="Recurso exclusivo do Plano Premium"), 403
    
    try:
        coupon = Coupon.query.filter_by(id=coupon_id, store_id=store.id).first()
        
        if not coupon:
            return jsonify(error="Cupom não encontrado"), 404
        
        db.session.delete(coupon)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Cupom deletado com sucesso'
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao deletar cupom: {str(e)}"), 500

# --- PROMOÇÃO GLOBAL DA LOJA (sem restrição de plano) ---

@coupons_bp.route('/promotion', methods=['GET'], strict_slashes=False)
@login_required
def get_promotion():
    """Obtém a configuração de promoção global (percentual) da loja"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    promo = Coupon.query.filter_by(store_id=store.id, code='PROMO_GLOBAL').first()
    if promo and promo.is_active and promo.type == 'percent' and promo.value > 0:
        return jsonify({
            'active': True,
            'percent': float(promo.value)
        })
    return jsonify({'active': False, 'percent': 0.0})

@coupons_bp.route('/promotion', methods=['PATCH'], strict_slashes=False)
@login_required
def set_promotion():
    """Ativa/desativa promoção global e define o percentual"""
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    data = request.json or {}
    active = bool(data.get('active', False))
    percent = float(data.get('percent', 0))
    if percent < 0 or percent > 100:
        return jsonify(error="Percentual inválido (0-100)"), 400
    try:
        promo = Coupon.query.filter_by(store_id=store.id, code='PROMO_GLOBAL').first()
        if not promo:
            promo = Coupon(
                store_id=store.id,
                code='PROMO_GLOBAL',
                type='percent',
                value=percent if active else 0.0,
                use_limit=None,
                use_count=0,
                is_active=active
            )
            db.session.add(promo)
        else:
            promo.type = 'percent'
            promo.value = percent if active else 0.0
            promo.is_active = active
        db.session.commit()
        return jsonify({'success': True, 'active': promo.is_active, 'percent': float(promo.value)})
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao salvar promoção: {str(e)}"), 500

