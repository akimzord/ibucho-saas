document.addEventListener('DOMContentLoaded', () => {
            
    // PASSO IMPORTANTE: Lemos o slug do atributo data- na tag <body>
    const STORE_SLUG = document.body.dataset.storeSlug;

    const storeNameHeader = document.getElementById('store-name-header');
    const chatMessages = document.getElementById('chat-messages');
    const chatInput = document.getElementById('chat-input');
    const poweredByFooter = document.getElementById('powered-by-footer'); // Rodapé da marca
    
    const messageTemplate = document.getElementById('message-template');
    const optionButtonTemplate = document.getElementById('option-button-template');
    const addressFormTemplate = document.getElementById('address-form-template');
    const paymentFormTemplate = document.getElementById('payment-form-template');

    let order = [];
    let customerInfo = {};
    let paymentInfo = {};
    let currentStep = 'start';
    let storeData = null; // Guarda nome, nº whatsapp e PLANO
    let menuData = null; // Guarda o cardápio

    // --- Início ---
    (async () => {
        try {
            await fetchStoreData();
        } catch (error) {
            console.error("Erro ao carregar dados:", error);
            addMessageToChat("Erro ao conectar. Tente recarregar a página.", "bot");
        }
    })();
    
    // 1. Buscar Dados da Loja e Cardápio (via API Flask)
    async function fetchStoreData() {
        if (!STORE_SLUG) {
            addMessageToChat("Erro: Loja não encontrada.", "bot");
            return;
        }
        
        try {
            const response = await fetch(`/api/store/${STORE_SLUG}`);
            if (!response.ok) {
                throw new Error('Não foi possível encontrar a loja.');
            }
            
            const data = await response.json();
            storeData = data.store;
            menuData = data.menu;
            
            document.title = storeData.name;
            storeNameHeader.textContent = storeData.name;
            
            // --- MOSTRA A MARCA SE FOR PLANO GRÁTIS ---
            if (storeData.plan === 'free') {
                poweredByFooter.classList.remove('hidden');
            }
            // -------------------------------------------
            
            runStep();
            
        } catch (error) {
            console.error("Erro ao buscar dados da loja:", error);
            addMessageToChat(error.message, "bot");
        }
    }

    // 2. Adicionar Mensagem ao Chat (UI)
    function addMessageToChat(text, sender = 'bot', isHtml = false) {
        const messageClone = messageTemplate.content.cloneNode(true);
        const messageEl = messageClone.querySelector('.message');
        
        if (isHtml) {
            messageEl.innerHTML = text;
        } else {
            messageEl.textContent = text;
        }
        
        if (sender === 'bot') {
            messageEl.classList.add('bg-white', 'self-start', 'rounded-tl-none');
        } else {
            messageEl.classList.add('bg-[#DCF8C6]', 'self-end', 'rounded-tr-none');
        }
        
        chatMessages.appendChild(messageEl);
        scrollToBottom();
    }

    // 3. Limpar e Preencher a Área de Input (UI)
    function setInputArea(elements) {
        chatInput.innerHTML = '';
        if (Array.isArray(elements)) {
            elements.forEach(el => chatInput.appendChild(el));
        } else {
            chatInput.appendChild(elements);
        }
    }
    
    // 4. Rolar para o Fim do Chat
    function scrollToBottom() {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
    
    // 5. Criar Botão (Helper)
    function createButton(text, value, classes = []) {
        const buttonClone = optionButtonTemplate.content.cloneNode(true);
        const buttonEl = buttonClone.querySelector('button');
        buttonEl.textContent = text;
        
        if (classes.includes('skip')) {
            buttonEl.classList.add('bg-white', 'text-gray-600', 'border-gray-300', 'hover:bg-gray-50', 'text-center');
        } else {
            buttonEl.classList.add('bg-white', 'text-teal-700', 'border-teal-600', 'hover:bg-teal-50');
        }
        
        buttonEl.addEventListener('click', () => handleAction(value));
        return buttonEl;
    }

    // 6. Criar Botão de Item (com verificação de estoque)
    function createItemButton(item, stepName) {
        // (Lógica original... permanece a mesma)
        const btn = createButton("", { step: stepName, item: item });
        let stockLabel = "";
        let isOutOfStock = false;
        const stockType = item.stockType || 'unlimited';
        let stockQty = item.stockQty || 0;
        
        const itemInOrder = order.find(o => o.id === item.id);
        if (itemInOrder) {
            stockQty -= itemInOrder.qty;
        }

        if (stockType === 'outofstock' || (stockType === 'limited' && stockQty <= 0)) {
            isOutOfStock = true;
            stockLabel = "<small class='block text-red-500 font-bold'>ESGOTADO</small>";
        } else if (stockType === 'limited') {
            stockLabel = `<small class='block text-blue-600 font-medium'>Restam: ${stockQty} unid.</small>`;
        }

        btn.innerHTML = `
            <strong>${item.name}</strong> - (R$ ${item.price.toFixed(2)})
            <small class="block text-gray-600 font-normal">${item.description}</small>
            ${stockLabel}
        `;
        
        if (isOutOfStock) {
            btn.disabled = true;
            btn.classList.add('opacity-60', 'cursor-not-allowed', 'bg-gray-100');
            btn.classList.remove('hover:bg-teal-50', 'border-teal-600', 'text-teal-700');
            btn.classList.add('border-gray-300', 'text-gray-500');
        }
        return btn;
    }

    // 7. Lógica Principal do Chat (Controlador de Passos)
    function runStep() {
        // (Lógica original dos 'cases'... permanece a mesma)
        switch (currentStep) {
            case 'start':
                addMessageToChat(`Olá! 👋 Bem-vindo à ${storeData.name}. Vamos começar seu pedido?`, "bot");
                setInputArea([ createButton("Sim, vamos lá!", { step: 'start' }) ]);
                break;
            
            case 'burgers':
                addMessageToChat("Qual hambúrguer você gostaria de pedir hoje?", "bot");
                const burgerButtons = (menuData.burgers || []).map(item => createItemButton(item, 'burgers'));
                burgerButtons.push(createButton("Não quero hambúrguer", { step: 'burgers', item: null }, ['skip']));
                setInputArea(burgerButtons);
                break;

            case 'extras':
                addMessageToChat("Algo mais para acompanhar?", "bot");
                const extraButtons = (menuData.extras || []).map(item => createItemButton(item, 'extras'));
                extraButtons.push(createButton("Não quero complementos", { step: 'extras', item: null }, ['skip']));
                setInputArea(extraButtons);
                break;

            case 'drinks':
                addMessageToChat("E para beber?", "bot");
                const drinkButtons = (menuData.drinks || []).map(item => createItemButton(item, 'drinks'));
                drinkButtons.push(createButton("Não quero bebida", { step: 'drinks', item: null }, ['skip']));
                setInputArea(drinkButtons);
                break;
            
            case 'address':
                addMessageToChat("Estamos quase lá! Por favor, preencha seus dados para a entrega:", "bot");
                const addressFormClone = addressFormTemplate.content.cloneNode(true);
                addressFormClone.getElementById('address-form').addEventListener('submit', (e) => {
                    e.preventDefault();
                    const formData = new FormData(e.target);
                    const data = Object.fromEntries(formData.entries());
                    handleAction({ step: 'address', data: data });
                });
                setInputArea(addressFormClone);
                break;
            
            case 'payment':
                addMessageToChat("Qual será a forma de pagamento?", "bot");
                const paymentFormClone = paymentFormTemplate.content.cloneNode(true);
                
                const form = paymentFormClone.getElementById('payment-form');
                const changeSection = paymentFormClone.getElementById('change-section');
                const changeForInput = paymentFormClone.getElementById('change-for-input');
                
                form.elements.payment_method.forEach(radio => {
                    radio.addEventListener('change', (e) => {
                        changeSection.style.display = (e.target.value === 'Dinheiro') ? 'flex' : 'none';
                    });
                });
                form.elements.needs_change.forEach(radio => {
                    radio.addEventListener('change', (e) => {
                        const needs = e.target.value === 'sim';
                        changeForInput.style.display = needs ? 'block' : 'none';
                        changeForInput.required = needs;
                    });
                });
                
                form.addEventListener('submit', (e) => {
                    e.preventDefault();
                    const formData = new FormData(e.target);
                    const data = Object.fromEntries(formData.entries());
                    handleAction({ step: 'payment', data: data });
                });
                setInputArea(paymentFormClone);
                break;
                
            case 'summary':
                // (Lógica original de 'summary'... permanece a mesma)
                let total = 0;
                let summaryHtml = [
                    "<b>Seu pedido está pronto!</b>",
                    "<div class='summary bg-gray-200 p-4 rounded-lg mt-2 border border-gray-300'>",
                    "<strong>Resumo do Pedido:</strong>",
                    "<ul class='list-none pl-0 my-2 space-y-1'>"
                ];
                
                if (order.length === 0) {
                    summaryHtml.push("<li>Nenhum item selecionado.</li>");
                } else {
                    order.forEach(item => {
                        const itemTotal = item.price * item.qty;
                        total += itemTotal;
                        summaryHtml.push(`<li>${item.qty}x ${item.name} - (R$ ${itemTotal.toFixed(2)})</li>`);
                    });
                }
                
                summaryHtml.push(
                    "</ul>",
                    "<hr class='border-t border-dashed border-gray-400 my-2'>",
                    `<strong>Total: R$ ${total.toFixed(2)}</strong>`,
                    `<br><small>Pagamento: ${paymentInfo.payment_method}</small>`,
                    "</div>",
                    "<p class='mt-3'><strong>Importante:</strong> Assim que enviar o pedido pelo WhatsApp, realize o pagamento (se for PIX) ou aguarde o motoboy com a maquininha/troco.</p>"
                );
                
                addMessageToChat(summaryHtml.join("\n"), "bot", true);
                
                const finalButtons = [];
                if (storeData.whatsappNumber && storeData.whatsappNumber.length > 8) {
                    const finalButton = document.createElement('button');
                    finalButton.id = "finalize-button";
                    finalButton.classList.add('w-full', 'block', 'text-center', 'p-3.5', 'rounded-lg', 'font-bold', 'transition', 'duration-200', 'border', 'bg-green-500', 'text-white', 'hover:bg-green-600', 'border-green-500', 'flex', 'items-center', 'justify-center', 'gap-2');
                    finalButton.innerHTML = "Finalizar Pedido no WhatsApp";
                    finalButton.addEventListener('click', () => handleAction({ step: 'finalize' })); 
                    finalButtons.push(finalButton);
                } else {
                    addMessageToChat("⚠️ Ops! O dono desta loja ainda não configurou o número de WhatsApp para receber pedidos.", "bot");
                }
                finalButtons.push(createButton("Fazer Novo Pedido", { step: 'reset' }, ['skip']));
                setInputArea(finalButtons);
                break;
        }
    }
    
    // 8. Processador de Ações
    async function handleAction(value) {
        // (Lógica original... com exceção do 'finalize')
        const { step, item, data } = value;
        
        if (item) {
            const existingItem = order.find(i => i.id === item.id);
            if (existingItem) {
                addMessageToChat(`Quero +1 ${item.name}`, 'user');
                addMessageToChat(`Anotado! Mais um ${item.name}.`, 'bot');
                addToOrder(item, false);
            } else {
                addMessageToChat(`Quero: 1x ${item.name}`, 'user');
                addToOrder(item, true);
            }
        }

        switch (step) {
            case 'start': currentStep = 'burgers'; break;
            case 'burgers':
                if (item) addMessageToChat(`Ótima escolha! O ${item.name} é um dos nossos campeões. 🏆`, 'bot');
                else addMessageToChat("Certo, sem burgers por enquanto. 👍", 'bot');
                currentStep = 'extras';
                break;
            case 'extras':
                if (item) addMessageToChat(`Perfeito! ${item.name} adicionado(a).`, 'bot');
                else addMessageToChat("Ok, sem complementos.", 'bot');
                currentStep = 'drinks';
                break;
            case 'drinks':
                if (item) addMessageToChat(`${item.name} para refrescar! 🥤`, 'bot');
                else addMessageToChat("Sem bebidas, anotado!", 'bot');
                currentStep = 'address';
                break;
            case 'address':
                customerInfo = data;
                const addressHtml = `Meus dados de entrega:<br><strong>Nome:</strong> ${customerInfo.name}<br><strong>Fone:</strong> ${customerInfo.phone}<br><strong>Endereço:</strong> ${customerInfo.street}, ${customerInfo.neighborhood}`;
                addMessageToChat(addressHtml, 'user', true);
                currentStep = 'payment';
                break;
            case 'payment':
                paymentInfo = data;
                let paymentHtml = `Forma de Pagamento: <strong>${paymentInfo.payment_method}</strong>`;
                if (paymentInfo.payment_method === 'Dinheiro' && paymentInfo.needs_change === 'sim') {
                    paymentHtml += `<br><small>(Troco para R$ ${paymentInfo.change_for})</small>`;
                }
                addMessageToChat(paymentHtml, 'user', true);
                currentStep = 'summary';
                break;
            
            // --- 'FINALIZE' ATUALIZADO (com 'catch' melhorado) ---
            case 'finalize':
                const finalizeButton = document.getElementById('finalize-button');
                if (finalizeButton.disabled) return;

                finalizeButton.disabled = true;
                finalizeButton.innerHTML = '<div class="spinner"></div> Registrando pedido...';

                try {
                    const total = order.reduce((acc, item) => acc + (item.price * item.qty), 0);
                    
                    const response = await fetch('/api/order', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({
                            storeSlug: STORE_SLUG,
                            customer: customerInfo,
                            payment: paymentInfo,
                            items: order,
                            total: total
                        })
                    });

                    // Pega a mensagem de erro da API
                    const data = await response.json();
                    if (!response.ok) {
                        throw new Error(data.message || "Erro ao salvar pedido.");
                    }
                    
                    const waLink = generateWhatsAppLink(total);
                    window.open(waLink, '_blank');
                    
                    finalizeButton.innerHTML = 'Pedido Enviado ✔';
                    addMessageToChat("Pedido salvo! Você já pode fechar esta janela.", "bot");

                } catch (error) {
                    // Exibe a mensagem de erro específica (ex: limite atingido)
                    console.error("Erro ao finalizar pedido:", error);
                    addMessageToChat(`⚠️ ${error.message}. Não foi possível enviar seu pedido.`, "bot");
                    finalizeButton.disabled = false;
                    finalizeButton.innerHTML = "Tentar novamente";
                }
                return;
            
            case 'reset':
                window.location.reload(); 
                return; 
        }
        
        runStep();
    }
    
    // 9. Funções Auxiliares do Pedido
    function addToOrder(item, isNew) {
        // (Lógica original... permanece a mesma)
        if (!isNew) {
            const existingItem = order.find(i => i.id === item.id);
            if (existingItem) existingItem.qty += 1;
        } else {
            order.push({ 
                id: item.id, 
                name: item.name,
                price: item.price,
                stockType: item.stockType,
                qty: 1 
            });
        }
    }
    
    function generateWhatsAppLink(total) {
        // (Lógica original... permanece a mesma)
        const lines = [
            `*NOVO PEDIDO - ${storeData.name}*`, "",
            `*Cliente:* ${customerInfo.name}`,
            `*Telefone:* ${customerInfo.phone}`, "",
            "*Endereço de Entrega:*",
            `Rua: ${customerInfo.street}`,
            `Bairro: ${customerInfo.neighborhood}`,
            `Ref.: ${customerInfo.reference}`, "",
            "*Itens do Pedido:*",
        ];

        order.forEach(item => {
            const itemTotal = item.price * item.qty;
            lines.push(`- ${item.qty}x ${item.name} (R$ ${itemTotal.toFixed(2)})`);
        });

        lines.push("");
        lines.push("*Forma de Pagamento:*");
        lines.push(`- ${paymentInfo.payment_method}`);
        if (paymentInfo.payment_method === 'Dinheiro' && paymentInfo.needs_change === 'sim') {
            lines.push(`  - Precisa de troco (Troco para R$ ${paymentInfo.change_for})`);
        } else {
            lines.push("  - Não precisa de troco");
        }
        lines.push("");
        lines.push(`*Total a Pagar:* R$ ${total.toFixed(2)}`);

        const message = lines.join("\n");
        let whatsappNumber = storeData.whatsappNumber.replace(/[^0-9]/g, '');
        // Se não começar com 55, adiciona
        if (!whatsappNumber.startsWith('55')) {
            whatsappNumber = '55' + whatsappNumber;
        }
        return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
    }
});