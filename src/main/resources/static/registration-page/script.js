// ===== Ссылки на элементы страницы =====
const emailInput = document.querySelector('.email-input');
const errorMessageEmail = document.querySelector('.error-message-email');
const getCodeBtn = document.querySelector('.get-code-button');

const verificationSection = document.querySelector('.verification-section');
const giveCodeSection = document.querySelector('.give-code-section');

const codeInput = document.querySelector('.code-input');
const giveCodeBtn = document.querySelector('.give-code-button');
const errorMessageCode = document.querySelector('.error-message-code');
const successMessage = document.querySelector('.success-message');
const sentEmail = document.getElementById('sent-email');

// ===== Вспомогательные функции =====

function showEmailError(message) {
    errorMessageEmail.textContent = message;
    errorMessageEmail.style.display = 'block';
}

function clearEmailError() {
    errorMessageEmail.style.display = 'none';
}

function validateEmail(email) {
    const value = email.trim().toLowerCase();
    const isValid = value.endsWith('@tpu.ru') && value.length > '@tpu.ru'.length;

    if (!isValid) {
        showEmailError('Ошибка. Неверно введена почта или она не принадлежит ТПУ');
    } else {
        clearEmailError();
    }

    return isValid;
}

// ===== Шаг 1: запросить код =====

getCodeBtn.addEventListener('click', async () => {
    if (!validateEmail(emailInput.value)) {
        return;
    }

    const email = emailInput.value.trim().toLowerCase();
    const originalText = getCodeBtn.textContent;

    getCodeBtn.disabled = true;
    getCodeBtn.textContent = 'Отправляем...';

    try {
        const response = await apiFetch('/auth/request-code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });

        if (!response.ok) {
            let message = 'Не удалось отправить код. Проверьте почту или попробуйте позже.';
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (error) {
                // тело не JSON
            }
            showEmailError(message);
            return;
        }

        sentEmail.textContent = email;
        verificationSection.style.display = 'none';
        giveCodeSection.style.display = 'block';
        codeInput.focus();
    } catch (error) {
        showEmailError('Сервер недоступен. Проверьте подключение.');
    } finally {
        getCodeBtn.disabled = false;
        getCodeBtn.textContent = originalText;
    }
});

emailInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        getCodeBtn.click();
    }
});

// ===== Шаг 2: подтвердить код =====

codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
    errorMessageCode.style.display = 'none';
});

codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        giveCodeBtn.click();
    }
});

giveCodeBtn.addEventListener('click', async () => {
    const code = codeInput.value.trim();

    if (code.length !== 6) {
        errorMessageCode.textContent = 'Введите шестизначный код подтверждения';
        errorMessageCode.style.display = 'block';
        return;
    }

    const email = emailInput.value.trim().toLowerCase();
    const originalText = giveCodeBtn.textContent;

    giveCodeBtn.disabled = true;
    giveCodeBtn.textContent = 'Проверяем...';

    try {
        const response = await apiFetch('/auth/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, code })
        });

        if (!response.ok) {
            let message = 'Неверный код';
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (error) {
                // тело не JSON
            }
            errorMessageCode.textContent = message;
            errorMessageCode.style.display = 'block';
            return;
        }

        const data = await response.json();
        setToken(data.token);

        giveCodeSection.style.display = 'none';
        successMessage.style.display = 'block';

        setTimeout(() => {
            window.location.href = '../main-page/index.html';
        }, 600);
    } catch (error) {
        errorMessageCode.textContent = 'Сервер недоступен. Проверьте подключение.';
        errorMessageCode.style.display = 'block';
    } finally {
        giveCodeBtn.disabled = false;
        giveCodeBtn.textContent = originalText;
    }
});