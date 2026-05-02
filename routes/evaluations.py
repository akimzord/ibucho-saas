from flask import Blueprint, request, jsonify
import json
from flask_login import login_required, current_user
from models import db, Store, Order, Evaluation
from sqlalchemy import func
from sqlalchemy.exc import DataError
from datetime import datetime
import re

evaluations_bp = Blueprint('evaluations_bp', __name__)

@evaluations_bp.route('/store/<string:slug_loja>/evaluate', methods=['POST'])
def create_evaluation(slug_loja):
    """Endpoint público para criar uma avaliação de pedido"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    data = request.json
    
    # Validações
    if not data:
        return jsonify(error="Dados não fornecidos"), 400
    
    order_id = data.get('order_id')
    rating = data.get('rating')
    comment = data.get('comment', '')
    
    if not order_id or not rating:
        return jsonify(error="order_id e rating são obrigatórios"), 400
    
    # Validação: rating deve estar entre 1 e 5
    try:
        rating = int(rating)
        if rating < 1 or rating > 5:
            return jsonify(error="Rating deve estar entre 1 e 5"), 400
    except (ValueError, TypeError):
        return jsonify(error="Rating deve ser um número"), 400
    
    # Validação: Verificar se o pedido pertence à loja
    order = Order.query.get(order_id)
    if not order or order.store_id != store.id:
        return jsonify(error="Pedido não encontrado ou não pertence a esta loja"), 404
    
    # Validação: Verificar se já existe avaliação para este pedido
    existing_evaluation = Evaluation.query.filter_by(order_id=order_id).first()
    if existing_evaluation:
        return jsonify(error="Este pedido já foi avaliado"), 400
    
    # Criar avaliação
    try:
        new_evaluation = Evaluation(
            store_id=store.id,
            order_id=order_id,
            rating=rating,
            comment=comment.strip() if comment else None,
            is_visible=True
        )
        
        db.session.add(new_evaluation)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Avaliação registrada com sucesso!',
            'evaluation_id': new_evaluation.id
        }), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao registrar avaliação: {str(e)}"), 500

@evaluations_bp.route('/store/<string:slug_loja>/evaluations', methods=['GET'], strict_slashes=False)
def get_store_evaluations(slug_loja):
    """Endpoint público para obter avaliações de uma loja (apenas visíveis)"""
    store = Store.query.filter_by(slug=slug_loja).first()
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Busca apenas avaliações visíveis com JOIN na tabela orders
    evaluations = db.session.query(Evaluation, Order)\
        .join(Order, Evaluation.order_id == Order.id)\
        .filter(
            Evaluation.store_id == store.id,
            Evaluation.is_visible == True
        )\
        .order_by(Evaluation.created_at.desc())\
        .all()
    
    # Calcula média
    avg_rating = db.session.query(func.avg(Evaluation.rating))\
        .filter_by(store_id=store.id, is_visible=True)\
        .scalar()
    
    evaluations_data = []
    for eval_obj, order in evaluations:
        # Extrai o nome do cliente do customer_info do pedido
        customer_name = 'Cliente'
        if order.customer_info:
            try:
                info = order.customer_info if isinstance(order.customer_info, dict) else json.loads(order.customer_info)
                customer_name = info.get('name') or info.get('customer_name') or customer_name
            except Exception:
                pass
        
        evaluations_data.append({
            'id': eval_obj.id,
            'rating': eval_obj.rating,
            'comment': eval_obj.comment,
            'created_at': eval_obj.created_at.strftime('%d/%m/%Y'),
            'order_id': eval_obj.order_id,
            'customer_name': customer_name,
            'reply': eval_obj.reply
        })
    
    return jsonify({
        'store_slug': slug_loja,
        'average_rating': round(float(avg_rating), 1) if avg_rating else 0.0,
        'total_evaluations': len(evaluations_data),
        'evaluations': evaluations_data
    })

@evaluations_bp.route('/admin/evaluations', methods=['GET'])
@login_required
def get_admin_evaluations():
    """Endpoint admin para obter todas as avaliações da loja (incluindo não visíveis)"""
    store = current_user.store
    
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    
    # Busca todas as avaliações (incluindo não visíveis)
    evaluations = Evaluation.query.filter_by(store_id=store.id)\
        .order_by(Evaluation.created_at.desc()).all()
    
    # Calcula estatísticas
    avg_rating = db.session.query(func.avg(Evaluation.rating))\
        .filter_by(store_id=store.id)\
        .scalar()
    
    total_evaluations = len(evaluations)
    visible_evaluations = sum(1 for e in evaluations if e.is_visible)
    
    evaluations_data = []
    for eval in evaluations:
        # Busca o pedido relacionado
        order = Order.query.get(eval.order_id)
        customer_name = 'N/A'
        delivery_time_minutes = None
        
        if order:
            # Extrai o nome do cliente do customer_info
            if order.customer_info:
                try:
                    info = order.customer_info if isinstance(order.customer_info, dict) else json.loads(order.customer_info)
                    customer_name = info.get('name') or info.get('customer_name') or customer_name
                except Exception:
                    pass
            
            # Calcula o tempo de entrega (diferença entre criação do pedido e criação da avaliação)
            if order.created_at and eval.created_at:
                time_diff = eval.created_at - order.created_at
                delivery_time_minutes = int(time_diff.total_seconds() / 60)
        
        evaluations_data.append({
            'id': eval.id,
            'order_id': eval.order_id,
            'customer_name': customer_name,
            'rating': eval.rating,
            'comment': eval.comment,
            'is_visible': eval.is_visible,
            'created_at': eval.created_at.strftime('%d/%m/%Y %H:%M'),
            'delivery_time_minutes': delivery_time_minutes,
            'reply': eval.reply
        })
    
    return jsonify({
        'statistics': {
            'average_rating': round(float(avg_rating), 1) if avg_rating else 0.0,
            'total_evaluations': total_evaluations,
            'visible_evaluations': visible_evaluations
        },
        'evaluations': evaluations_data
    })
@evaluations_bp.route('/admin/evaluations/<int:evaluation_id>/reply', methods=['PATCH'])
@login_required
def reply_evaluation(evaluation_id):
    store = current_user.store
    if not store:
        return jsonify(error="Loja não encontrada"), 404
    data = request.json or {}
    reply_text = (data.get('reply') or '').strip()
    try:
        evaluation = Evaluation.query.filter_by(id=evaluation_id, store_id=store.id).first()
        if not evaluation:
            return jsonify(error="Avaliação não encontrada"), 404
        evaluation.reply = reply_text if reply_text else None
        evaluation.reply_created_at = datetime.utcnow() if reply_text else None
        try:
            db.session.commit()
        except DataError as de:
            db.session.rollback()
            if 'Incorrect string value' in str(de):
                safe_reply = re.sub(r'[\U00010000-\U0010FFFF]', '', reply_text or '')
                evaluation.reply = safe_reply if safe_reply else None
                evaluation.reply_created_at = datetime.utcnow() if safe_reply else None
                db.session.commit()
            else:
                raise
        return jsonify(success=True)
    except Exception as e:
        db.session.rollback()
        return jsonify(error=f"Erro ao responder avaliação: {str(e)}"), 500
