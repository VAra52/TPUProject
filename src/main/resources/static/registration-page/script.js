// ===== Ссылки на элементы страницы =====
const emailInput = document.querySelector('.email-input');
const errorMessageEmail = document.querySelector('.error-message-email');
const getCodeBtn = document.querySelector('.get-code-button');

const verificationSection = document.querySelector('.verification-section');
const giveCodeSection = document.querySelector('.give-code-section');

const codeInput = document.querySelector('.code-input');
const giveCodeBtn = document.querySelector('.give-code-button');
const resendCodeBtn = document.querySelector('.resend-code-button');
const resendHint = document.getElementById('resend-hint');
const errorMessageCode = document.querySelector('.error-message-code');
const successMessage = document.querySelector('.success-message');
const sentEmail = document.getElementById('sent-email');

// Сервер не даёт запрашивать новый код чаще раза в минуту.
const RESEND_COOLDOWN_SECONDS = 60;
let resendTimerId = null;

// ===== Вспомогательные функции =====

function showEmailError(message) {
    errorMessageEmail.textContent = message;
    errorMessageEmail.style.display = 'block';
}

function clearEmailError() {
    errorMessageEmail.style.display = 'none';
}

function showCodeError(message) {
    errorMessageCode.textContent = message;
    errorMessageCode.style.display = 'block';
}

function clearCodeError() {
    errorMessageCode.style.display = 'none';
}

function showResendHint(message) {
    resendHint.textContent = message;
    resendHint.style.display = message ? 'block' : 'none';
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

// Блокирует кнопку «Отправить код заново» на время кулдауна и показывает отсчёт.
function startResendCooldown(seconds) {
    stopResendCooldown();

    let left = seconds;

    function render() {
        resendCodeBtn.disabled = true;
        resendCodeBtn.textContent = `Отправить код заново через ${left} с`;
    }

    render();

    resendTimerId = setInterval(() => {
        left -= 1;

        if (left <= 0) {
            stopResendCooldown();
            return;
        }

        render();
    }, 1000);
}

function stopResendCooldown() {
    if (resendTimerId !== null) {
        clearInterval(resendTimerId);
        resendTimerId = null;
    }

    resendCodeBtn.disabled = false;
    resendCodeBtn.textContent = 'Отправить код заново';
}

// Один запрос кода. Возвращает { ok, status, message } вместо исключений.
async function requestCode(email) {
    const response = await apiFetch('/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
    });

    if (response.ok) {
        return { ok: true, status: response.status };
    }

    let message = 'Не удалось отправить код. Проверьте почту или попробуйте позже.';

    try {
        const data = await response.json();
        message = data.message || message;
    } catch (error) {
        // тело не JSON
    }

    return { ok: false, status: response.status, message };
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
        const result = await requestCode(email);

        if (!result.ok) {
            showEmailError(result.message);
            return;
        }

        sentEmail.textContent = email;
        verificationSection.style.display = 'none';
        giveCodeSection.style.display = 'block';
        codeInput.value = '';
        clearCodeError();
        showResendHint('');
        codeInput.focus();
        startResendCooldown(RESEND_COOLDOWN_SECONDS);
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
    clearCodeError();
});

codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !giveCodeBtn.disabled) {
        giveCodeBtn.click();
    }
});

giveCodeBtn.addEventListener('click', async () => {
    if (giveCodeBtn.disabled) {
        return;
    }

    const code = codeInput.value.trim();

    if (code.length !== 6) {
        showCodeError('Введите шестизначный код подтверждения');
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
            let errorCode = null;

            try {
                const data = await response.json();
                message = data.message || message;
                errorCode = data.error || null;
            } catch (error) {
                // тело не JSON
            }

            showCodeError(message);

            // Код сгорел (истёк или лимит попыток) — сразу разрешаем запросить новый.
            if (response.status === 429 || errorCode === 'code_expired' || errorCode === 'too_many_attempts') {
                stopResendCooldown();
                resendCodeBtn.focus();
            }

            return;
        }

        const data = await response.json();
        setToken(data.token);

        stopResendCooldown();
        giveCodeSection.style.display = 'none';
        successMessage.style.display = 'block';

        setTimeout(() => {
            window.location.href = '../main-page/index.html';
        }, 600);
    } catch (error) {
        showCodeError('Сервер недоступен. Проверьте подключение.');
    } finally {
        giveCodeBtn.disabled = false;
        giveCodeBtn.textContent = originalText;
    }
});

// ===== Повторная отправка кода =====

resendCodeBtn.addEventListener('click', async () => {
    const email = emailInput.value.trim().toLowerCase();

    if (!email) {
        return;
    }

    stopResendCooldown();
    resendCodeBtn.disabled = true;
    resendCodeBtn.textContent = 'Отправляем...';

    try {
        const result = await requestCode(email);

        if (result.ok) {
            codeInput.value = '';
            clearCodeError();
            showResendHint('Новый код отправлен. Проверьте почту.');
            codeInput.focus();
            startResendCooldown(RESEND_COOLDOWN_SECONDS);
            return;
        }

        if (result.status === 429) {
            startResendCooldown(RESEND_COOLDOWN_SECONDS);
            showCodeError(result.message);
            return;
        }

        stopResendCooldown();
        showCodeError(result.message);
    } catch (error) {
        stopResendCooldown();
        showCodeError('Сервер недоступен. Проверьте подключение.');
    }
});
