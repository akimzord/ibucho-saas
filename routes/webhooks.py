from flask import Blueprint, request, jsonify, current_app
from models import db, Order, Store, User
import mercadopago
import logging
from datetime import datetime, timedelta

webhooks_bp = Blueprint('webhooks_bp', __name__)

@webhooks_bp.route('/webhook/test-update/<payment_id>', methods=['POST'], strict_slashes=False)
def test_webhook_update(payment_id):
    """Endpoint de teste para forçar atualização de status (apenas para debug)"""
    try:
        logging.info(f"🧪 [TESTE] Testando atualização de status para payment_id: {payment_id}")
        
        # Busca o pedido
        order = Order.query.filter_by(mp_payment_id=str(payment_id)).first()
        if not order:
            return jsonify({'error': 'Pedido não encontrado'}), 404
        
        # Busca status do pagamento na API do Mercado Pago
        store = order.store
        if not store:
            return jsonify({'error': 'Loja não encontrada'}), 404
        
        mp_mode = store.mp_mode or 'test'
        access_token = store.mp_test_access_token if mp_mode == 'test' else store.mp_prod_access_token
        
        if not access_token:
            return jsonify({'error': 'Access token não configurado'}), 400
        
        sdk = mercadopago.SDK(access_token)
        payment_response = sdk.payment().get(payment_id)
        
        if payment_response.get("status") != 200:
            return jsonify({
                'error': 'Erro ao buscar pagamento no MP',
                'mp_status': payment_response.get('status'),
                'message': payment_response.get('message')
            }), 400
        
        payment = payment_response.get("response", {})
        payment_status = payment.get("status")
        payment_status_detail = payment.get("status_detail", "N/A")
        payment_date_approved = payment.get("date_approved", "N/A")
        
        # Força atualização do status
        old_status = order.status
        waiting_statuses = ["Aguardando Pagamento", "pending"]
        payment_status_normalized = str(payment_status).lower() if payment_status else None
        
        logging.info(f"🧪 [TESTE] payment_status: '{payment_status}'")
        logging.info(f"🧪 [TESTE] payment_status_detail: '{payment_status_detail}'")
        logging.info(f"🧪 [TESTE] payment_date_approved: '{payment_date_approved}'")
        logging.info(f"🧪 [TESTE] order.status: '{order.status}'")
        logging.info(f"🧪 [TESTE] payment_status_normalized: '{payment_status_normalized}'")
        logging.info(f"🧪 [TESTE] order.status in waiting_statuses: {order.status in waiting_statuses}")
        
        if payment_status_normalized == "approved" and order.status in waiting_statuses:
            order.status = "Pagamento Realizado"
            db.session.commit()
            
            # Verifica se foi atualizado
            db.session.expire_all()
            verified_order = Order.query.filter_by(id=order.id).first()
            
            return jsonify({
                'success': True,
                'old_status': old_status,
                'new_status': verified_order.status,
                'payment_status': payment_status,
                'updated': verified_order.status == "Pagamento Realizado"
            }), 200
        else:
            return jsonify({
                'success': False,
                'current_status': order.status,
                'payment_status': payment_status,
                'payment_status_normalized': payment_status_normalized,
                'status_in_waiting': order.status in waiting_statuses,
                'reason': 'Condições não satisfeitas para atualização'
            }), 200
        
    except Exception as e:
        logging.error(f"🧪 [TESTE] Erro: {str(e)}", exc_info=True)
        return jsonify({'error': str(e), 'type': type(e).__name__}), 500

@webhooks_bp.route('/webhook/diagnose/<payment_id>', methods=['GET'], strict_slashes=False)
def diagnose_webhook(payment_id):
    """Endpoint de diagnóstico para verificar pedido no banco de dados"""
    try:
        logging.info(f"🔍 [DIAGNÓSTICO] Iniciando diagnóstico para payment_id: {payment_id}")
        
        # Tenta buscar o pedido de diferentes formas
        results = {
            'payment_id': payment_id,
            'searches': []
        }
        
        # 1. Busca como string
        order_str = Order.query.filter_by(mp_payment_id=str(payment_id)).first()
        results['searches'].append({
            'method': 'filter_by(mp_payment_id=str(payment_id))',
            'found': order_str is not None,
            'order_id': order_str.id if order_str else None,
            'status': order_str.status if order_str else None,
            'mp_payment_id': order_str.mp_payment_id if order_str else None
        })
        
        # 2. Busca como int convertido para string
        try:
            payment_id_int = int(payment_id)
            order_int_str = Order.query.filter_by(mp_payment_id=str(payment_id_int)).first()
            results['searches'].append({
                'method': f'filter_by(mp_payment_id=str(int({payment_id})))',
                'found': order_int_str is not None,
                'order_id': order_int_str.id if order_int_str else None,
                'status': order_int_str.status if order_int_str else None,
                'mp_payment_id': order_int_str.mp_payment_id if order_int_str else None
            })
        except:
            results['searches'].append({
                'method': f'filter_by(mp_payment_id=str(int({payment_id})))',
                'found': False,
                'error': 'Não foi possível converter para int'
            })
        
        # 3. Busca usando LIKE
        order_like = Order.query.filter(Order.mp_payment_id.like(f"%{payment_id}%")).first()
        results['searches'].append({
            'method': f'filter(Order.mp_payment_id.like("%{payment_id}%"))',
            'found': order_like is not None,
            'order_id': order_like.id if order_like else None,
            'status': order_like.status if order_like else None,
            'mp_payment_id': order_like.mp_payment_id if order_like else None
        })
        
        # Lista todos os pedidos com mp_payment_id
        all_orders = Order.query.filter(Order.mp_payment_id.isnot(None)).limit(10).all()
        results['all_orders_with_mp_id'] = [
            {
                'id': o.id,
                'mp_payment_id': o.mp_payment_id,
                'mp_payment_id_type': str(type(o.mp_payment_id)),
                'mp_payment_id_repr': repr(o.mp_payment_id),
                'status': o.status,
                'created_at': o.created_at.isoformat() if o.created_at else None
            }
            for o in all_orders
        ]
        
        # Se encontrou o pedido, mostra detalhes completos
        order = order_str or order_int_str or order_like
        if order:
            results['order_found'] = True
            results['order_details'] = {
                'id': order.id,
                'status': order.status,
                'mp_payment_id': order.mp_payment_id,
                'mp_payment_id_type': str(type(order.mp_payment_id)),
                'mp_payment_id_repr': repr(order.mp_payment_id),
                'mp_payment_id_len': len(order.mp_payment_id) if order.mp_payment_id else 0,
                'total': order.total,
                'created_at': order.created_at.isoformat() if order.created_at else None,
                'store_id': order.store_id
            }
            
            # Verifica condições de atualização
            waiting_statuses = ["Aguardando Pagamento", "pending"]
            results['update_conditions'] = {
                'current_status': order.status,
                'status_in_waiting': order.status in waiting_statuses,
                'waiting_statuses': waiting_statuses
            }
            
            # Tenta buscar status do pagamento no Mercado Pago
            try:
                store = order.store
                if store:
                    mp_mode = store.mp_mode or 'test'
                    access_token = store.mp_test_access_token if mp_mode == 'test' else store.mp_prod_access_token
                    
                    if access_token:
                        sdk = mercadopago.SDK(access_token)
                        payment_response = sdk.payment().get(payment_id)
                        
                        if payment_response.get("status") == 200:
                            payment = payment_response.get("response", {})
                            payment_status = payment.get("status")
                            payment_status_detail = payment.get("status_detail", "N/A")
                            payment_date_approved = payment.get("date_approved", "N/A")
                            
                            results['mercado_pago_status'] = {
                                'payment_status': payment_status,
                                'payment_status_detail': payment_status_detail,
                                'payment_date_approved': payment_date_approved,
                                'payment_status_normalized': str(payment_status).lower() if payment_status else None,
                                'is_approved': str(payment_status).lower() == "approved" if payment_status else False
                            }
                            
                            # Adiciona diagnóstico de por que não está atualizando
                            if str(payment_status).lower() != "approved":
                                results['diagnosis'] = f"Pagamento ainda está '{payment_status}' no Mercado Pago. O webhook só atualiza quando o status for 'approved'."
                            elif order.status not in waiting_statuses:
                                results['diagnosis'] = f"Pedido já foi processado (status atual: '{order.status}'). Não será atualizado novamente."
                            else:
                                results['diagnosis'] = "Condições satisfeitas - o webhook deveria atualizar o status quando for chamado novamente."
                        else:
                            results['mercado_pago_status'] = {
                                'error': 'Erro ao buscar pagamento no Mercado Pago',
                                'mp_status': payment_response.get('status'),
                                'message': payment_response.get('message')
                            }
                    else:
                        results['mercado_pago_status'] = {
                            'error': 'Access token não configurado para esta loja'
                        }
                else:
                    results['mercado_pago_status'] = {
                        'error': 'Loja não encontrada'
                    }
            except Exception as e:
                results['mercado_pago_status'] = {
                    'error': str(e),
                    'type': type(e).__name__
                }
        else:
            results['order_found'] = False
        
        return jsonify(results), 200
        
    except Exception as e:
        logging.error(f"🔍 [DIAGNÓSTICO] Erro: {str(e)}", exc_info=True)
        return jsonify({'error': str(e), 'type': type(e).__name__}), 500

@webhooks_bp.route('/webhook/mercadopago', methods=['GET', 'POST'], strict_slashes=False)
def mercadopago_webhook():
    """
    Endpoint público para receber notificações do Mercado Pago
    
    Este endpoint aceita:
    - GET: Health check do Mercado Pago
    - POST: Notificações de pagamento (payment.created, payment.updated, etc.)
    
    Para testar manualmente:
    - GET: curl http://seu-dominio/api/webhook/mercadopago
    - POST: curl -X POST http://seu-dominio/api/webhook/mercadopago -H "Content-Type: application/json" -d '{"type":"payment","action":"payment.created","data":{"id":"123"}}'
    """
    # CORREÇÃO CRÍTICA: Try/except no nível mais alto para capturar QUALQUER erro
    try:
        # Suporte para GET (health check do Mercado Pago)
        if request.method == 'GET':
            logging.info("🔔 [WEBHOOK] Health check GET recebido do Mercado Pago")
            logging.info(f"🔔 [WEBHOOK] GET - Remote addr: {request.remote_addr}")
            logging.info(f"🔔 [WEBHOOK] GET - User-Agent: {request.headers.get('User-Agent', 'N/A')}")
            logging.info(f"🔔 [WEBHOOK] GET - Host: {request.host}")
            return jsonify(status='ok', message='Webhook endpoint is active'), 200
        
        # Log inicial DETALHADO para diagnóstico (POST recebido)
        logging.info(f"🔔🔔🔔 [WEBHOOK] ===== POST RECEBIDO DO MERCADO PAGO =====")
        logging.info(f"🔔 [WEBHOOK] POST recebido de {request.remote_addr}")
        logging.info(f"🔔 [WEBHOOK] Host: {request.host}")
        logging.info(f"🔔 [WEBHOOK] Path: {request.path}")
        logging.info(f"🔔 [WEBHOOK] Method: {request.method}")
        logging.info(f"🔔 [WEBHOOK] Content-Type: {request.headers.get('Content-Type', 'N/A')}")
        logging.info(f"🔔 [WEBHOOK] User-Agent: {request.headers.get('User-Agent', 'N/A')}")
        logging.info(f"🔔 [WEBHOOK] Query String: {request.query_string.decode() if request.query_string else 'N/A'}")
        
        # CORREÇÃO CRÍTICA: Extração RÁPIDA do campo action ANTES de qualquer processamento pesado
        # O Mercado Pago pode enviar dados no body (JSON) ou na query string
        data = {}
        action = None
        
        try:
            data = request.json or {}
        except Exception as json_error:
            # Se falhar ao parsear JSON, continua com dict vazio
            logging.warning(f"Webhook Mercado Pago - ⚠️ Erro ao parsear JSON: {str(json_error)}")
            data = {}
        
        # CORREÇÃO CRÍTICA: Verificar action IMEDIATAMENTE, antes de logs pesados ou queries
        # Tenta extrair action de diferentes lugares (body JSON ou headers)
        action = data.get('action')
        if not action:
            # Tenta extrair de headers ou query string se não estiver no body
            action = request.headers.get('X-Mercado-Pago-Action') or request.args.get('action')
        
        logging.info(f"🔔 [WEBHOOK] Action extraído: '{action}' (None? {action is None})")
        
        # CORREÇÃO CRÍTICA: Early return para payment.created ANTES de qualquer processamento ou log pesado
        # IMPORTANTE: Se action for None ou vazio, NÃO faz early return - processa normalmente
        if action and action == 'payment.created':
            payment_id_created = None
            if isinstance(data.get('data'), dict):
                payment_id_created = data.get('data', {}).get('id')
            elif data.get('data'):
                payment_id_created = data.get('data')
            
            logging.info(f"🔔 [WEBHOOK] ✅ Evento 'payment.created' detectado - Payment ID: {payment_id_created}")
            logging.info(f"🔔 [WEBHOOK] ✅ Retornando 200 OK IMEDIATAMENTE (sem processamento)")
            logging.info(f"🔔 [WEBHOOK] ⚠️ NOTA: payment.created é apenas uma notificação inicial, não requer ação")
            # Retorna 200 OK imediatamente, sem fazer queries ao banco, logs pesados ou processamento
            return jsonify({"status": "recebido", "message": "Evento payment.created recebido", "payment_id": payment_id_created}), 200
        
        # Logs detalhados APENAS após confirmar que não é payment.created
        logging.info(f"🔔 [WEBHOOK] Campo 'action' extraído: '{action}' (tipo: {type(action)}, None? {action is None})")
        logging.info(f"🔔 [WEBHOOK] Body recebido (resumido): type={data.get('type')}, action={action}, data_id={data.get('data', {}).get('id') if isinstance(data.get('data'), dict) else data.get('data')}")
        
        # Log detalhado do data completo para debug (apenas chaves principais)
        if data:
            data_keys = list(data.keys())
            logging.info(f"🔔 [WEBHOOK] Chaves no data: {data_keys}")
            if 'data' in data:
                if isinstance(data['data'], dict):
                    logging.info(f"🔔 [WEBHOOK] data.id = {data['data'].get('id')}")
                    logging.info(f"🔔 [WEBHOOK] data completo = {data['data']}")
                else:
                    logging.info(f"🔔 [WEBHOOK] data (não dict) = {data['data']}")
        else:
            logging.warning(f"🔔 [WEBHOOK] ⚠️ Data está vazio após processamento inicial!")
        
        # CORREÇÃO: Se não houver JSON no body OU se vier pela query string, lê da query string
        # O Mercado Pago às vezes envia dados apenas na query string (não no body)
        query_string_params = dict(request.args)
        logging.info(f"🔔 [WEBHOOK] Query string completa: {query_string_params}")
        
        # Verifica se há dados na query string que não estão no body
        query_type = request.args.get('type')
        query_data_id = request.args.get('data.id')
        query_action = request.args.get('action')
        
        # Se houver dados na query string, adiciona ao dict data (pode complementar ou substituir)
        if query_type or query_data_id:
            if not data:
                data = {}
            if query_type:
                data['type'] = query_type
            if query_data_id:
                if 'data' not in data:
                    data['data'] = {}
                if isinstance(data['data'], dict):
                    data['data']['id'] = query_data_id
                else:
                    data['data'] = {'id': query_data_id}
            if query_action:
                data['action'] = query_action
                action = query_action  # Atualiza action se veio na query string
                logging.info(f"🔔 [WEBHOOK] Action extraída da query string: '{action}'")
        
        logging.info(f"🔔 [WEBHOOK] Dados finais após processar query string: {data}")
        logging.info(f"🔔 [WEBHOOK] Action final: '{action}'")
        
        # O Mercado Pago envia o tipo de notificação e o ID do pagamento
        # Pode vir em diferentes formatos: data.id ou data['id'] ou action.data.id
        notification_type = data.get('type') or request.args.get('type')
        
        # Ignora outros tipos de webhook (ex: 'application')
        if notification_type != 'payment':
            logging.info(f"Webhook Mercado Pago - Tipo de notificação ignorado: {notification_type}")
            return jsonify({"status": "ignorado", "message": "Tipo de notificação não suportado"}), 200
        
        # Processa apenas notificações do tipo 'payment'
        payment_id = None
        
        logging.info(f"🔔 [WEBHOOK] Iniciando extração de payment_id...")
        
        # 1. Tenta diferentes formatos de notificação (JSON body)
        if 'data' in data:
            if isinstance(data['data'], dict):
                payment_id = data['data'].get('id')
                logging.info(f"🔔 [WEBHOOK] Payment ID extraído de data['data']['id']: {payment_id}")
            elif isinstance(data['data'], (int, str)):
                payment_id = str(data['data'])
                logging.info(f"🔔 [WEBHOOK] Payment ID extraído de data['data'] (direto): {payment_id}")
        
        # 2. Tenta formato alternativo (action.data.id)
        if not payment_id and 'action' in data and isinstance(data['action'], dict):
            payment_id = data.get('action', {}).get('data', {}).get('id')
            if payment_id:
                logging.info(f"🔔 [WEBHOOK] Payment ID extraído de action.data.id: {payment_id}")
        
        # 3. Tenta query string (formato: ?data.id=21 ou ?data.id=21&type=payment)
        # A ordem dos parâmetros não importa, request.args.get() funciona independente
        if not payment_id:
            payment_id = request.args.get('data.id')
            if payment_id:
                logging.info(f"🔔 [WEBHOOK] Payment ID extraído da query string (data.id): {payment_id}")
        
        # 4. Tenta outras variações da query string
        if not payment_id:
            # Tenta 'data_id' ou outras variações
            for key in request.args.keys():
                if 'id' in key.lower() and 'data' in key.lower():
                    payment_id = request.args.get(key)
                    if payment_id:
                        logging.info(f"🔔 [WEBHOOK] Payment ID extraído da query string ({key}): {payment_id}")
                        break
        
        if not payment_id:
            logging.error(f"🔔 [WEBHOOK] ❌ Payment ID não encontrado nos dados recebidos!")
            logging.error(f"🔔 [WEBHOOK] ❌ Data: {data}")
            logging.error(f"🔔 [WEBHOOK] ❌ Query string: {dict(request.args)}")
            return jsonify({"status": "ignorado", "message": "Payment ID não encontrado"}), 200
        
        mp_payment_id = str(payment_id)
        logging.info(f"🔔 [WEBHOOK] ✅ Payment ID extraído com sucesso: {mp_payment_id}")
        
        # Busca o pedido pelo mp_payment_id
        logging.info(f"🔔 [WEBHOOK] Buscando pedido com mp_payment_id='{mp_payment_id}'...")
        order = Order.query.filter_by(mp_payment_id=mp_payment_id).first()
        
        if not order:
            logging.warning(f"🔔 [WEBHOOK] ⚠️ Pedido não encontrado com mp_payment_id='{mp_payment_id}' (tipo string)")
            # Tenta buscar por ID numérico também (caso o MP envie apenas o número)
            try:
                payment_id_int = int(payment_id)
                payment_id_str = str(payment_id_int)
                logging.info(f"🔔 [WEBHOOK] Tentando buscar com ID numérico: '{payment_id_str}'")
                order = Order.query.filter_by(mp_payment_id=payment_id_str).first()
                if order:
                    logging.info(f"🔔 [WEBHOOK] ✅ Pedido encontrado com ID numérico!")
            except (ValueError, TypeError) as e:
                logging.warning(f"🔔 [WEBHOOK] ⚠️ Erro ao converter payment_id para int: {str(e)}")
                pass
            
            if not order:
                # Log detalhado para debug
                all_orders_with_mp_id = Order.query.filter(Order.mp_payment_id.isnot(None)).limit(10).all()
                total_orders_with_mp = Order.query.filter(Order.mp_payment_id.isnot(None)).count()
                logging.error(f"🔔 [WEBHOOK] ❌ Pedido não encontrado para mp_payment_id: {mp_payment_id}")
                logging.error(f"🔔 [WEBHOOK] ❌ Total de pedidos com mp_payment_id no banco: {total_orders_with_mp}")
                if all_orders_with_mp_id:
                    mp_ids_in_db = [o.mp_payment_id for o in all_orders_with_mp_id]
                    logging.error(f"🔔 [WEBHOOK] ❌ Exemplos de mp_payment_id no banco: {mp_ids_in_db}")
                    logging.error(f"🔔 [WEBHOOK] ❌ Comparação: buscando '{mp_payment_id}' (tipo: {type(mp_payment_id)})")
                    for mp_id_example in mp_ids_in_db:
                        logging.error(f"🔔 [WEBHOOK] ❌   Exemplo no banco: '{mp_id_example}' (tipo: {type(mp_id_example)}, match? {mp_payment_id == str(mp_id_example)})")
                # Retorna 200 para o MP não tentar de novo, pois o pedido não é nosso
                return jsonify({"status": "ignorado", "message": f"Pedido não encontrado localmente para payment_id: {mp_payment_id}"}), 200
        
        logging.info(f"🔔 [WEBHOOK] ✅ Pedido encontrado: ID={order.id}, Status='{order.status}', mp_payment_id='{order.mp_payment_id}'")
        
        # CORREÇÃO: Re-query do pedido para garantir que está na sessão atual (CRÍTICO)
        # O objeto pode estar desconectado da sessão após múltiplos commits na criação
        order_id = order.id
        old_status_before_requery = order.status
        logging.info(f"🔔 [WEBHOOK] ✅ Pedido encontrado inicialmente: ID {order_id}, Status: '{old_status_before_requery}', mp_payment_id: '{order.mp_payment_id}'")
        logging.info(f"🔔 [WEBHOOK] 🔄 Expirando sessão e re-query do pedido para garantir sessão ativa...")
        
        # Expira a sessão atual para limpar cache
        db.session.expire_all()
        
        # Re-query o pedido diretamente do banco para garantir que está na sessão atual
        order = Order.query.filter_by(id=order_id).first()
        
        if not order:
            logging.error(f"🔔 [WEBHOOK] ❌ Erro: Pedido {order_id} não encontrado após re-query!")
            # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
            logging.warning(f"🔔 [WEBHOOK] ⚠️ Retornando 200 OK mesmo com erro para evitar retries do MP")
            return jsonify({"status": "ignorado", "message": "Pedido não encontrado após re-query"}), 200
        
        current_status_after_requery = order.status
        logging.info(f"🔔 [WEBHOOK] ✅ Pedido re-queryado: ID {order.id}, Status atual: '{current_status_after_requery}', mp_payment_id: '{order.mp_payment_id}'")
        logging.info(f"🔔 [WEBHOOK] ✅ Objeto está na sessão atual e pronto para modificação")
        
        # Verifica se o status mudou entre as queries (pode ter sido atualizado por outro processo)
        if old_status_before_requery != current_status_after_requery:
            logging.warning(f"🔔 [WEBHOOK] ⚠️ ATENÇÃO: Status mudou entre queries! Antes: '{old_status_before_requery}', Depois: '{current_status_after_requery}'")
        
        # Busca os detalhes do pagamento na API do Mercado Pago
        # Nota: Precisamos do access_token da loja para buscar os detalhes
        # Vamos buscar através do relacionamento store
        store = order.store
        
        if not store:
            logging.error(f"Webhook Mercado Pago - ❌ Loja não encontrada para o pedido: {order.id}")
            # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
            logging.warning(f"Webhook Mercado Pago - ⚠️ Retornando 200 OK mesmo com erro para evitar retries do MP")
            return jsonify({"status": "ignorado", "message": "Loja não encontrada"}), 200
        
        # Busca credenciais baseadas no modo de operação atual da loja
        mp_mode = store.mp_mode or 'test'
        access_token = None
        
        if mp_mode == 'test':
            access_token = store.mp_test_access_token
        else:
            access_token = store.mp_prod_access_token
        
        if not access_token:
            logging.error(f"Webhook Mercado Pago - ❌ Access token não configurado para modo '{mp_mode}' na loja {store.id}")
            # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
            logging.warning(f"Webhook Mercado Pago - ⚠️ Retornando 200 OK mesmo com erro para evitar retries do MP")
            return jsonify({"status": "ignorado", "message": "Lojista não configurou o pagamento"}), 200
        
        logging.info(f"Webhook Mercado Pago - 🔍 Buscando detalhes do pagamento {mp_payment_id} na API do Mercado Pago (modo: {mp_mode})")
        
        try:
            sdk = mercadopago.SDK(access_token)
            payment_response = sdk.payment().get(mp_payment_id)
            
            logging.info(f"Webhook Mercado Pago - 📥 Resposta da API MP - Status HTTP: {payment_response.get('status')}, Response keys: {list(payment_response.get('response', {}).keys()) if payment_response.get('response') else 'N/A'}")
            
            if payment_response.get("status") != 200:
                error_msg = payment_response.get('message', 'Erro desconhecido')
                error_response = payment_response.get('response', {})
                logging.error(f"Webhook Mercado Pago - ❌ Erro ao buscar detalhes do pagamento {mp_payment_id} no MP - Status: {payment_response.get('status')}, Message: {error_msg}, Response: {error_response}")
                # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
                logging.warning(f"Webhook Mercado Pago - ⚠️ Retornando 200 OK mesmo com erro na API do MP para evitar retries")
                return jsonify({"status": "ignorado", "message": f"Erro ao buscar detalhes do pagamento: {error_msg}"}), 200
            
            payment = payment_response.get("response", {})
            
            if not payment:
                logging.error(f"Webhook Mercado Pago - ❌ Resposta da API MP não contém dados de pagamento")
                # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
                logging.warning(f"Webhook Mercado Pago - ⚠️ Retornando 200 OK mesmo com erro para evitar retries do MP")
                return jsonify({"status": "ignorado", "message": "Dados de pagamento não encontrados na resposta da API"}), 200
            
            payment_status = payment.get("status")
            payment_status_detail = payment.get("status_detail", "N/A")
            payment_date_approved = payment.get("date_approved", "N/A")
            
            logging.info(f"🔔 [WEBHOOK] 📊 Status do MP: '{payment_status}' (status_detail: '{payment_status_detail}')")
            logging.info(f"🔔 [WEBHOOK] 📊 Status Local Atual do pedido: '{order.status}'")
            logging.info(f"🔔 [WEBHOOK] 📊 Payment ID do MP: {payment.get('id')}")
            logging.info(f"🔔 [WEBHOOK] 📊 Date Approved: {payment_date_approved}")
            
            # Log detalhado do pagamento (com tratamento seguro para campos que podem não existir)
            try:
                logging.info(f"🔔 [WEBHOOK] 📋 Detalhes completos do pagamento MP:")
                logging.info(f"🔔 [WEBHOOK]   - ID: {payment.get('id')}")
                logging.info(f"🔔 [WEBHOOK]   - Status: {payment_status}")
                logging.info(f"🔔 [WEBHOOK]   - Status Detail: {payment_status_detail}")
                logging.info(f"🔔 [WEBHOOK]   - Date Created: {payment.get('date_created', 'N/A')}")
                logging.info(f"🔔 [WEBHOOK]   - Date Approved: {payment_date_approved}")
                logging.info(f"🔔 [WEBHOOK]   - Transaction Amount: {payment.get('transaction_amount', 'N/A')}")
            except Exception as log_error:
                logging.warning(f"🔔 [WEBHOOK] ⚠️ Erro ao logar detalhes do pagamento: {str(log_error)}")
            
        except Exception as api_error:
            logging.error(f"Erro ao chamar API do Mercado Pago: {str(api_error)}", exc_info=True)
            # CORREÇÃO: Retornar 200 OK mesmo em caso de erro para evitar 502
            logging.warning(f"Webhook Mercado Pago - ⚠️ Retornando 200 OK mesmo com exceção na API do MP para evitar retries")
            return jsonify({"status": "ignorado", "message": f"Erro ao consultar MP: {str(api_error)}"}), 200
        
        # Verifica o Status e Atualiza o Banco (Ação Crítica)
        # Aceita tanto 'Aguardando Pagamento' quanto 'pending' como status inicial
        # Log CRÍTICO antes de verificar condições
        logging.info(f"🔔 [WEBHOOK] ===== INÍCIO VERIFICAÇÃO DE ATUALIZAÇÃO =====")
        logging.info(f"🔔 [WEBHOOK] 📊 payment_status='{payment_status}' (type: {type(payment_status)}, str: {str(payment_status)})")
        logging.info(f"🔔 [WEBHOOK] 📊 order.status='{order.status}' (type: {type(order.status)}, str: {str(order.status)})")
        logging.info(f"🔔 [WEBHOOK] 📊 order.id={order.id}")
        logging.info(f"🔔 [WEBHOOK] 📊 mp_payment_id={mp_payment_id}")
        
        # Status que indicam que o pedido ainda está aguardando pagamento
        waiting_statuses = ["Aguardando Pagamento", "pending"]
        order_status_in_waiting = order.status in waiting_statuses
        payment_status_normalized = str(payment_status).lower() if payment_status else None
        is_approved = payment_status_normalized == "approved"
        
        logging.info(f"🔔 [WEBHOOK] 📊 waiting_statuses={waiting_statuses}")
        logging.info(f"🔔 [WEBHOOK] 📊 order.status='{order.status}'")
        logging.info(f"🔔 [WEBHOOK] 📊 order.status in waiting_statuses = {order_status_in_waiting}")
        logging.info(f"🔔 [WEBHOOK] 📊 payment_status='{payment_status}'")
        logging.info(f"🔔 [WEBHOOK] 📊 payment_status_normalized='{payment_status_normalized}'")
        logging.info(f"🔔 [WEBHOOK] 📊 is_approved = {is_approved}")
        logging.info(f"🔔 [WEBHOOK] 📊 Condição para atualizar (is_approved AND order_status_in_waiting) = {is_approved and order_status_in_waiting}")
        
        # Verifica se o status foi atualizado
        status_updated = False
        old_status = order.status
        new_status = None
        update_reason = None
        
        # Já normalizado acima
        # payment_status_normalized = str(payment_status).lower() if payment_status else None
        
        logging.info(f"🔔 [WEBHOOK] 📊 Avaliando condições para atualização...")
        logging.info(f"🔔 [WEBHOOK] 📊 payment_status_normalized == 'approved'? {payment_status_normalized == 'approved'}")
        logging.info(f"🔔 [WEBHOOK] 📊 order.status in waiting_statuses? {order_status_in_waiting}")
        
        if is_approved and order_status_in_waiting:
            new_status = "Pagamento Realizado"
            update_reason = "Pagamento aprovado pelo Mercado Pago"
            
            logging.info(f"🔔 [WEBHOOK] ✅✅✅ CONDIÇÕES SATISFEITAS - ATUALIZANDO STATUS!")
            logging.info(f"🔔 [WEBHOOK] 📝 Status atual (antes): '{old_status}'")
            logging.info(f"🔔 [WEBHOOK] 📝 Novo status (depois): '{new_status}'")
            logging.info(f"🔔 [WEBHOOK] 📝 Motivo: {update_reason}")
            
            # Atualiza o status
            order.status = new_status
            logging.info(f"🔔 [WEBHOOK] 📝 Status atribuído ao objeto: '{order.status}'")
            
            # Verifica se o objeto foi modificado na sessão
            if order in db.session.dirty:
                logging.info(f"🔔 [WEBHOOK] ✅ Objeto está marcado como 'dirty' (modificado) na sessão")
            else:
                logging.warning(f"🔔 [WEBHOOK] ⚠️ Objeto NÃO está marcado como 'dirty' na sessão!")
            
            try:
                logging.info(f"🔔 [WEBHOOK] 💾 Executando db.session.commit()...")
                db.session.commit()
                logging.info(f"🔔 [WEBHOOK] ✅ Commit executado com sucesso!")
                
                # CORREÇÃO: Verificação direta no banco de dados após commit (sem cache)
                logging.info(f"🔔 [WEBHOOK] 🔍 Verificando atualização diretamente no banco de dados...")
                db.session.expire_all()  # Expira sessão para forçar query fresh
                
                # Re-query direto do banco para confirmar atualização
                verified_order = Order.query.filter_by(id=order.id).first()
                
                if verified_order:
                    verified_status = verified_order.status
                    logging.info(f"🔔 [WEBHOOK] ✅ Verificação pós-commit (banco): order.status = '{verified_status}'")
                    logging.info(f"🔔 [WEBHOOK] ✅ Status esperado: '{new_status}'")
                    logging.info(f"🔔 [WEBHOOK] ✅ Status encontrado: '{verified_status}'")
                    logging.info(f"🔔 [WEBHOOK] ✅ Match? {verified_status == new_status}")
                    
                    if verified_status == new_status:
                        status_updated = True
                        logging.info(f"🔔 [WEBHOOK] ✅✅✅ CONFIRMADO NO BANCO DE DADOS!")
                        logging.info(f"🔔 [WEBHOOK] ✅✅✅ Pedido {order.id} atualizado de '{old_status}' para '{verified_status}'")
                        logging.info(f"🔔 [WEBHOOK] ✅✅✅ mp_payment_id: {mp_payment_id}")
                        logging.info(f"🔔 [WEBHOOK] ✅✅✅ payment_status do MP: '{payment_status}'")
                    else:
                        logging.error(f"🔔 [WEBHOOK] ❌❌❌ FALHA NA VERIFICAÇÃO NO BANCO!")
                        logging.error(f"🔔 [WEBHOOK] ❌ Status deveria ser '{new_status}' mas é '{verified_status}'")
                        logging.error(f"🔔 [WEBHOOK] ❌ Status após commit não corresponde ao esperado no banco de dados!")
                        logging.error(f"🔔 [WEBHOOK] ❌ Possível problema: commit não persistiu ou houve rollback silencioso")
                else:
                    logging.error(f"🔔 [WEBHOOK] ❌❌❌ ERRO: Pedido {order.id} não encontrado após commit para verificação!")
                    
            except Exception as commit_error:
                logging.error(f"🔔 [WEBHOOK] ❌❌❌ ERRO AO FAZER COMMIT: {str(commit_error)}", exc_info=True)

    except Exception as e:
        logging.error(f"🔔 [WEBHOOK] ❌ Erro geral no webhook do Mercado Pago: {str(e)}", exc_info=True)
        return jsonify({"status": "ignorado", "message": str(e)}), 200


# Rota de webhook PagBank removida (integração desativada)


# Rota de webhook PagSeguro removida (integração desativada)

# Rota de webhook PagBank removida (integração desativada)
@webhooks_bp.route('/webhook/pagbank', methods=['POST'], strict_slashes=False)
def pagbank_webhook():
    try:
        data = request.get_json(silent=True) or {}
        charges = data.get('charges') or []
        first_charge = charges[0] if isinstance(charges, list) and charges else {}
        status = (first_charge.get('status') or '').upper()
        if status != 'PAID':
            return jsonify(success=True, message=f'ignored status: {status or "unknown"}'), 200

        reference = data.get('reference_id') or first_charge.get('reference_id')
        user = None
        store = None
        if reference and str(reference).startswith('USER-'):
            try:
                uid = int(str(reference).split('USER-')[-1])
                user = User.query.get(uid)
            except Exception:
                user = None
        if not user and reference:
            store = Store.query.filter_by(slug=str(reference)).first()
            if store:
                user = store.user
        if not user:
            return jsonify(error='user not found'), 404
        store = user.store
        if not store:
            return jsonify(error='store not found'), 404
        now = datetime.utcnow()
        base_date = store.subscription_expires_at if (store.subscription_expires_at and store.subscription_expires_at > now) else now
        store.plan_type = 'premium'
        try:
            store.plan_created_at = now
        except Exception:
            pass
        store.subscription_expires_at = base_date + timedelta(days=30)
        db.session.commit()
        return jsonify(success=True), 200
    except Exception as e:
        db.session.rollback()
        logging.error(f"[PAGBANK] webhook error: {str(e)}", exc_info=True)
        return jsonify(error=str(e)), 500
