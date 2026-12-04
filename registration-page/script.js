// ===== Ссылки на элементы страницы =====

// Поле ввода почты и сообщение об ошибке
const emailInput = document.querySelector('.email-input');
const errorMessageEmail = document.querySelector('.error-message-email');
const getCodeBtn = document.querySelector('.get-code-button');

// Блоки с шагами подтверждения
const verificationSection = document.querySelector('.verification-section');
const giveCodeSection = document.querySelector('.give-code-section');

// Поле ввода кода, сообщение об ошибке и итоговое сообщение
const codeInput = document.querySelector('.code-input');
const giveCodeBtn = document.querySelector('.give-code-button');
const errorMessageCode = document.querySelector('.error-message-code');
const successMessage = document.querySelector('.success-message');
const sentEmail = document.getElementById('sent-email');

// ===== Проверка почты ТПУ =====

// Проверяет, что введённая почта принадлежит домену @tpu.ru.
// Возвращает true, если почта корректна, и показывает или скрывает ошибку.
function validateEmail(email) {
    const value = email.trim().toLowerCase();
    const isValid = value.endsWith('@tpu.ru') && value.length > '@tpu.ru'.length;

    errorMessageEmail.style.display = isValid ? 'none' : 'block';
    return isValid;
}

// Обработчик кнопки «Получить код»:
// проверяет почту и переключает страницу на второй шаг
getCodeBtn.addEventListener('click', () => {
    if (!validateEmail(emailInput.value)) {
        return;
    }

    // Запоминаем адрес, на который «отправлен» код
    sentEmail.textContent = emailInput.value.trim().toLowerCase();
    verificationSection.style.display = 'none';
    giveCodeSection.style.display = 'block';
    codeInput.focus();
});

// Нажатие Enter в поле почты запускает проверку
emailInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        getCodeBtn.click();
    }
});

// ===== Подтверждение кода =====

// Разрешаем вводить в поле кода только цифры (не больше шести)
codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
    errorMessageCode.style.display = 'none';
});

// Нажатие Enter в поле кода запускает проверку
codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        giveCodeBtn.click();
    }
});

// Обработчик кнопки «Подтвердить код»:
// проверяет длину кода и показывает сообщение об успехе
giveCodeBtn.addEventListener('click', () => {
    if (codeInput.value.length !== 6) {
        errorMessageCode.style.display = 'block';
        return window.location.href = '../main-page/index.html';
    }

    errorMessageCode.style.display = 'none';
    window.location.href = '../main-page/index.html'
    giveCodeSection.style.display = 'none';
    successMessage.style.display = 'block';

});
