from flask import Blueprint, request, jsonify
from flask_login import login_required, current_user
from models import db, DeliveryFee
from sqlalchemy import func

delivery_fees_bp = Blueprint('delivery_fees_bp', __name__)

@delivery_fees_bp.route('/delivery-fees', methods=['GET'], strict_slashes=False)
@login_required
def get_delivery_fees():
    """Lista todas as taxas de entrega do lojista logado"""
    try:
        fees = DeliveryFee.query.filter_by(tenant_id=current_user.id).order_by(DeliveryFee.city, DeliveryFee.neighborhood).all()
        
        fees_list = []
        for fee in fees:
            fees_list.append({
                'id': fee.id,
                'city': fee.city,
                'neighborhood': fee.neighborhood,
                'fee': float(fee.fee)
            })
        
        return jsonify(fees_list)
        
    except Exception as e:
        return jsonify(error=f"Erro ao buscar taxas: {str(e)}"), 500

@delivery_fees_bp.route('/delivery-fees', methods=['POST'], strict_slashes=False)
@login_required
def create_delivery_fee():
    """Cria uma nova taxa de entrega"""
    data = request.json
    
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    city = data.get('city', '').strip()
    neighborhood = data.get('neighborhood', '').strip()
    fee = data.get('fee')
    
    # Validações
    if not city:
        return jsonify(error="Cidade é obrigatória"), 400
    
    if not neighborhood:
        return jsonify(error="Bairro é obrigatório"), 400
    
    try:
        fee_value = float(fee)
        if fee_value < 0:
            return jsonify(error="Taxa deve ser maior ou igual a zero"), 400
    except (ValueError, TypeError):
        return jsonify(error="Taxa inválida"), 400
    
    # Verifica se já existe taxa para este bairro/cidade
    existing = DeliveryFee.query.filter_by(
        tenant_id=current_user.id,
        city=city,
        neighborhood=neighborhood
    ).first()
    
    if existing:
        return jsonify(error=f"Taxa para {neighborhood}, {city} já existe"), 400
    
    try:
        new_fee = DeliveryFee(
            tenant_id=current_user.id,
            city=city,
            neighborhood=neighborhood,
            fee=fee_value
        )
        
        db.session.add(new_fee)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Taxa criada com sucesso',
            'fee': {
                'id': new_fee.id,
                'city': new_fee.city,
                'neighborhood': new_fee.neighborhood,
                'fee': float(new_fee.fee)
            }
        }), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao criar taxa: {str(e)}"), 500

@delivery_fees_bp.route('/delivery-fees/<int:fee_id>', methods=['PATCH'], strict_slashes=False)
@login_required
def update_delivery_fee(fee_id):
    """Atualiza o valor de uma taxa de entrega"""
    fee = DeliveryFee.query.filter_by(id=fee_id, tenant_id=current_user.id).first()
    
    if not fee:
        return jsonify(error="Taxa não encontrada"), 404
    
    data = request.json
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    try:
        if 'fee' in data:
            fee_value = float(data['fee'])
            if fee_value < 0:
                return jsonify(error="Taxa deve ser maior ou igual a zero"), 400
            fee.fee = fee_value
        
        if 'neighborhood' in data:
            neighborhood = data['neighborhood'].strip()
            if neighborhood:
                # Verifica se já existe outra taxa com mesmo bairro/cidade
                existing = DeliveryFee.query.filter(
                    DeliveryFee.id != fee_id,
                    DeliveryFee.tenant_id == current_user.id,
                    DeliveryFee.city == fee.city,
                    DeliveryFee.neighborhood == neighborhood
                ).first()
                
                if existing:
                    return jsonify(error=f"Taxa para {neighborhood}, {fee.city} já existe"), 400
                
                fee.neighborhood = neighborhood
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Taxa atualizada com sucesso',
            'fee': {
                'id': fee.id,
                'city': fee.city,
                'neighborhood': fee.neighborhood,
                'fee': float(fee.fee)
            }
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao atualizar taxa: {str(e)}"), 500

@delivery_fees_bp.route('/delivery-fees/<int:fee_id>', methods=['DELETE'], strict_slashes=False)
@login_required
def delete_delivery_fee(fee_id):
    """Remove uma taxa de entrega"""
    fee = DeliveryFee.query.filter_by(id=fee_id, tenant_id=current_user.id).first()
    
    if not fee:
        return jsonify(error="Taxa não encontrada"), 404
    
    try:
        db.session.delete(fee)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Taxa removida com sucesso'
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao remover taxa: {str(e)}"), 500

