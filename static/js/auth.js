document.addEventListener('DOMContentLoaded', () => {

    // --- Referências do DOM ---
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const showLogin = document.getElementById('show-login');
    const showRegister = document.getElementById('show-register');
    const formTitle = document.getElementById('form-title');
    const messageBox = document.getElementById('message-box');

    const slugInput = document.getElementById('register-store-slug');
    const slugFeedback = document.getElementById('slug-feedback');
    const slugMessage = document.getElementById('slug-message');
    const registerSubmitBtn = document.getElementById('register-submit-btn');

    // Novos elementos
    const accountTypeRadios = document.querySelectorAll('input[name="account-type"]');
    const nameInput = document.getElementById('register-name');
    const cpfCnpjInput = document.getElementById('register-cpf-cnpj');
    const passwordInput = document.getElementById('register-password');
    const strengthBar = document.getElementById('password-strength-bar');
    const strengthText = document.getElementById('password-strength-text');

    let isSlugAvailable = false;
    let slugCheckTimer = null;

    // --- Funções Auxiliares ---
    function showMessage(message, type = 'success') {
        messageBox.textContent = message;
        messageBox.className = `p-3 rounded-lg mb-6 text-center text-sm font-medium ${type === 'error' ? 'bg-red-900 bg-opacity-50 text-red-300 border border-red-700' : 'bg-green-900 bg-opacity-50 text-green-300 border border-green-700'
            }`;
        messageBox.classList.remove('hidden');
    }

    function slugify(text) {
        return text.toString().toLowerCase().trim()
            .replace(/\s+/g, '-')
            .replace(/[^\w\-]+/g, '')
            .replace(/\-\-+/g, '-');
    }

    function validateCPF(cpf) {
        cpf = cpf.replace(/[^\d]+/g, '');
        if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
        let add = 0;
        for (let i = 0; i < 9; i++) add += parseInt(cpf.charAt(i)) * (10 - i);
        let rev = 11 - (add % 11);
        if (rev === 10 || rev === 11) rev = 0;
        if (rev !== parseInt(cpf.charAt(9))) return false;
        add = 0;
        for (let i = 0; i < 10; i++) add += parseInt(cpf.charAt(i)) * (11 - i);
        rev = 11 - (add % 11);
        if (rev === 10 || rev === 11) rev = 0;
        if (rev !== parseInt(cpf.charAt(10))) return false;
        return true;
    }

    function validateCNPJ(cnpj) {
        cnpj = cnpj.replace(/[^\d]+/g, '');
        if (cnpj.length !== 14) return false;
        if (/^(\d)\1+$/.test(cnpj)) return false;

        let tamanho = cnpj.length - 2
        let numeros = cnpj.substring(0, tamanho);
        let digitos = cnpj.substring(tamanho);
        let soma = 0;
        let pos = tamanho - 7;
        for (let i = tamanho; i >= 1; i--) {
            soma += numeros.charAt(tamanho - i) * pos--;
            if (pos < 2) pos = 9;
        }
        let resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;
        if (resultado != digitos.charAt(0)) return false;

        tamanho = tamanho + 1;
        numeros = cnpj.substring(0, tamanho);
        soma = 0;
        pos = tamanho - 7;
        for (let i = tamanho; i >= 1; i--) {
            soma += numeros.charAt(tamanho - i) * pos--;
            if (pos < 2) pos = 9;
        }
        resultado = soma % 11 < 2 ? 0 : 11 - soma % 11;
        if (resultado != digitos.charAt(1)) return false;

        return true;
    }

    // --- Lógica de UI ---
    showRegister.addEventListener('click', (e) => {
        e.preventDefault();
        loginForm.classList.add('hidden');
        registerForm.classList.remove('hidden');
        formTitle.textContent = "Crie sua conta e configure sua loja.";
        messageBox.classList.add('hidden');
    });

    showLogin.addEventListener('click', (e) => {
        e.preventDefault();
        registerForm.classList.add('hidden');
        loginForm.classList.remove('hidden');
        formTitle.textContent = "Acesse sua conta para gerenciar seu cardápio.";
        messageBox.classList.add('hidden');
    });

    // --- Verificação de Link (Slug) em Tempo Real ---
    slugInput.addEventListener('input', () => {
        const slug = slugify(slugInput.value);
        slugInput.value = slug;
        isSlugAvailable = false;
        clearTimeout(slugCheckTimer);

        slugFeedback.style.display = 'flex';
        slugFeedback.innerHTML = '<div class="spinner"></div>';
        slugMessage.textContent = 'Verificando...';

        if (!slug) {
            slugFeedback.style.display = 'none';
            slugMessage.textContent = '';
            return;
        }

        slugCheckTimer = setTimeout(async () => {
            try {
                const response = await fetch(`/api/check_slug/${slug}`);
                const data = await response.json();

                if (data.available) {
                    isSlugAvailable = true;
                    slugFeedback.innerHTML = '<span class="text-green-400 font-bold">✔</span>';
                    slugMessage.textContent = 'Link disponível!';
                    slugMessage.classList.remove('text-red-400', 'text-yellow-400');
                    slugMessage.classList.add('text-green-400');
                } else {
                    isSlugAvailable = false;
                    slugFeedback.innerHTML = '<span class="text-red-400 font-bold">✖</span>';
                    slugMessage.textContent = 'Este link já está em uso.';
                    slugMessage.classList.remove('text-green-400', 'text-yellow-400');
                    slugMessage.classList.add('text-red-400');
                }
            } catch (error) {
                isSlugAvailable = false;
                slugFeedback.innerHTML = '<span class="text-yellow-400 font-bold">!</span>';
                slugMessage.textContent = 'Erro ao verificar. Tente novamente.';
                slugMessage.classList.remove('text-green-400', 'text-red-400');
                slugMessage.classList.add('text-yellow-400');
            }
        }, 500);
    });

    // --- Lógica de Tipo de Conta ---
    accountTypeRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            if (e.target.value === 'company') {
                nameInput.placeholder = "Razão Social";
                cpfCnpjInput.placeholder = "CNPJ";
            } else {
                nameInput.placeholder = "Nome Completo";
                cpfCnpjInput.placeholder = "CPF";
            }
            cpfCnpjInput.value = ''; // Limpa para evitar confusão
        });
    });

    // --- Máscara de CPF/CNPJ ---
    cpfCnpjInput.addEventListener('input', (e) => {
        let value = e.target.value.replace(/\D/g, '');
        if (value.length > 14) value = value.slice(0, 14);

        if (value.length > 11) {
            // CNPJ mask: 00.000.000/0000-00
            value = value.replace(/^(\d{2})(\d)/, '$1.$2');
            value = value.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3');
            value = value.replace(/\.(\d{3})(\d)/, '.$1/$2');
            value = value.replace(/(\d{4})(\d)/, '$1-$2');
        } else {
            // CPF mask: 000.000.000-00
            value = value.replace(/(\d{3})(\d)/, '$1.$2');
            value = value.replace(/(\d{3})(\d)/, '$1.$2');
            value = value.replace(/(\d{3})(\d{1,2})$/, '$1-$2');
        }
        e.target.value = value;
    });

    // --- Força da Senha ---
    passwordInput.addEventListener('input', () => {
        const val = passwordInput.value;
        let strength = 0;
        if (val.length >= 6) strength += 1;
        if (val.length >= 10) strength += 1;
        if (/[A-Z]/.test(val)) strength += 1;
        if (/[0-9]/.test(val)) strength += 1;
        if (/[^A-Za-z0-9]/.test(val)) strength += 1;

        let color = 'bg-red-500';
        let width = '0%';
        let text = '';

        if (val.length > 0) {
            switch (strength) {
                case 0:
                case 1:
                    width = '20%'; color = 'bg-red-500'; text = 'Muito Fraca'; break;
                case 2:
                    width = '40%'; color = 'bg-orange-500'; text = 'Fraca'; break;
                case 3:
                    width = '60%'; color = 'bg-yellow-500'; text = 'Média'; break;
                case 4:
                    width = '80%'; color = 'bg-blue-500'; text = 'Forte'; break;
                case 5:
                    width = '100%'; color = 'bg-green-500'; text = 'Muito Forte'; break;
            }
        }

        strengthBar.className = `h-full transition-all duration-300 ${color}`;
        strengthBar.style.width = width;
        strengthText.textContent = text;
    });

    // --- Lógica de Autenticação (Fetch API) ---

    // Login
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;

        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });

            const data = await response.json();

            if (response.ok && data.success) {
                showMessage("Login bem-sucedido! Redirecionando...", "success");
                window.location.href = '/dashboard';
            } else {
                showMessage(data.message || "Email ou senha inválidos.", "error");
                if (response.status === 403) {
                    const resendBtn = document.createElement('button');
                    resendBtn.type = 'button';
                    resendBtn.textContent = 'Reenviar verificação por email';
                    resendBtn.className = 'mt-2 text-sm font-bold text-ibucho-red underline';
                    resendBtn.addEventListener('click', async () => {
                        try {
                            const r = await fetch('/api/resend-verification', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ email })
                            });
                            const d = await r.json();
                            showMessage(d.message || 'Link enviado! Verifique seu email.', r.ok ? 'success' : 'error');
                        } catch (e) {
                            showMessage('Falha ao reenviar verificação.', 'error');
                        }
                    });
                    messageBox.appendChild(resendBtn);
                }
            }
        } catch (error) {
            showMessage("Erro de conexão. Tente novamente.", "error");
        }
    });

    // Registro
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Validações
        if (document.getElementById('register-password').value !== document.getElementById('register-confirm-password').value) {
            showMessage("As senhas não conferem.", "error");
            return;
        }
        if (!document.getElementById('register-terms').checked) {
            showMessage("Você precisa aceitar os Termos de Uso.", "error");
            return;
        }
        if (!isSlugAvailable) {
            showMessage("O link (slug) da loja não está disponível.", "error");
            return;
        }

        const cpfCnpjValue = cpfCnpjInput.value.replace(/\D/g, '');
        if (cpfCnpjValue.length === 11) {
            if (!validateCPF(cpfCnpjValue)) {
                showMessage("CPF inválido.", "error");
                return;
            }
        } else if (cpfCnpjValue.length === 14) {
            if (!validateCNPJ(cpfCnpjValue)) {
                showMessage("CNPJ inválido.", "error");
                return;
            }
        } else {
            showMessage("CPF ou CNPJ inválido.", "error");
            return;
        }

        const registerData = {
            email: document.getElementById('register-email').value,
            password: document.getElementById('register-password').value,
            confirmPassword: document.getElementById('register-confirm-password').value,
            terms: document.getElementById('register-terms').checked,
            storeName: document.getElementById('register-store-name').value,
            storeSlug: document.getElementById('register-store-slug').value,
            ownerInfo: {
                name: document.getElementById('register-name').value,
                cpfCnpj: document.getElementById('register-cpf-cnpj').value,
                address: document.getElementById('register-address').value,
                city: document.getElementById('register-city').value,
                state: document.getElementById('register-state').value,
                cep: document.getElementById('register-cep').value,
            }
        };

        registerSubmitBtn.disabled = true;
        registerSubmitBtn.textContent = 'Criando conta...';

        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(registerData)
            });

            const data = await response.json();

            if (response.ok && data.success) {
                const msg = "Conta criada! Verifique seu email para ativar sua conta. Se não encontrar na caixa de entrada, verifique também a caixa de spam. O remetente é contato@ibucho.me.";
                showMessage(msg, "success");
                registerSubmitBtn.disabled = false;
                registerSubmitBtn.textContent = 'Criar Conta Grátis';
                registerForm.classList.add('hidden');
                loginForm.classList.remove('hidden');
                formTitle.textContent = "Acesse sua conta para gerenciar seu cardápio.";
                messageBox.className = 'p-4 rounded-xl mb-6 text-center text-base font-semibold bg-green-100 text-green-800 border border-green-300';
            } else {
                showMessage(data.message || "Erro ao criar conta.", "error");
                registerSubmitBtn.disabled = false;
                registerSubmitBtn.textContent = 'Criar Conta Grátis';
            }
        } catch (error) {
            showMessage("Erro de conexão. Tente novamente.", "error");
            registerSubmitBtn.disabled = false;
            registerSubmitBtn.textContent = 'Criar Conta Grátis';
        }
    });
});
