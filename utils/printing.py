import json
import logging

try:
    import win32print
    import win32con
except Exception:
    win32print = None

def _safe_parse(val, default):
    if val is None:
        return default
    if isinstance(val, (dict, list)):
        return val
    try:
        return json.loads(val)
    except Exception:
        return default

def print_order_ticket(order, printer_name=None):
    try:
        if not win32print:
            logging.error("[PRINT] win32print não disponível. Instale pywin32.")
            return False

        customer = _safe_parse(order.customer_info, {})
        items = _safe_parse(order.items_info, [])

        lines = []
        lines.append("*** COMANDA - iBucho ***")
        lines.append(f"Pedido: #{order.id}")
        lines.append(f"Loja: {order.store.name if order.store else ''}")
        lines.append(f"Data: {order.created_at.strftime('%d/%m/%Y %H:%M')}")
        lines.append("------------------------------")
        for it in items:
            qty = it.get('quantity') or it.get('qty') or 1
            name = it.get('name') or ''
            obs = it.get('obs') or it.get('observation') or ''
            lines.append(f"{qty}x {name}")
            if obs:
                lines.append(f"  obs: {obs}")
        lines.append("------------------------------")
        lines.append(f"Cliente: {customer.get('name','')} - {customer.get('whatsapp','')}")
        lines.append(f"Total: R$ {float(order.total or 0):.2f}")
        lines.append("\n\n\n")

        content = ("\r\n".join(lines)).encode('utf-8', errors='ignore')

        printer = printer_name or win32print.GetDefaultPrinter()
        hPrinter = win32print.OpenPrinter(printer)
        try:
            hJob = win32print.StartDocPrinter(hPrinter, 1, ("Comanda iBucho", None, "RAW"))
            win32print.StartPagePrinter(hPrinter)
            win32print.WritePrinter(hPrinter, content)
            win32print.EndPagePrinter(hPrinter)
            win32print.EndDocPrinter(hPrinter)
        finally:
            win32print.ClosePrinter(hPrinter)
        logging.info(f"[PRINT] Comanda impressa no equipamento '{printer}' para pedido #{order.id}")
        return True
    except Exception as e:
        logging.error(f"[PRINT] Erro ao imprimir comanda: {e}", exc_info=True)
        return False
