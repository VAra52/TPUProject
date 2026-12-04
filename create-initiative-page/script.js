// ===== Настройки инициативы =====

// Сколько дней длится сбор подписей
const COLLECT_DAYS = 30;
// Цель по количеству подписей (верхняя граница прогресс-бара)
const SIGNERS_GOAL = 200;
// Стартовое количество подписей до подключения сервера
const START_SIGNERS = 15;

// Всё состояние ниже хранится только в памяти страницы.
// При подключении сервера здесь появятся запросы на получение и сохранение данных.

// ===== Ссылки на элементы страницы =====

// Ячейки таймера обратного отсчёта
const cdDays = document.getElementById('cd-days');
const cdHours = document.getElementById('cd-hours');
const cdMinutes = document.getElementById('cd-minutes');
const cdSeconds = document.getElementById('cd-seconds');
// Контейнер всего таймера (нужен, чтобы заменить его сообщением об окончании сбора)
const countdownBox = document.getElementById('countdown');

// Элементы блока со счётчиком подписей
const signersCount = document.getElementById('signers-count');
const progressBar = document.getElementById('progress-bar');
const signersHint = document.getElementById('signers-hint');
const signBtn = document.getElementById('sign-btn');

// Элементы формы создания инициативы
const topicInput = document.getElementById('topic');
const textArea = document.getElementById('initiative-text');
const charCount = document.getElementById('char-count');
const publishBtn = document.getElementById('publish-btn');

// ===== Таймер сбора подписей =====

// Возвращает дату окончания сбора подписей.
// Пока дедлайн считается от момента открытия страницы.
// В будущем его будет возвращать сервер.
function getDeadline() {
    return Date.now() + COLLECT_DAYS * 24 * 60 * 60 * 1000;
}

// Фиксируем дедлайн один раз при загрузке страницы
const deadline = getDeadline();

// Добавляет ведущий ноль к числам меньше 10 (7 -> "07")
function pad(value) {
    return String(value).padStart(2, '0');
}

// Пересчитывает оставшееся время и выводит его в ячейки таймера
function renderCountdown() {
    const diff = deadline - Date.now();

    // Если время вышло — показываем сообщение и останавливаем таймер
    if (diff <= 0) {
        countdownBox.classList.add('is-finished');
        countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Время сбора подписей истекло</span></div>';
        clearInterval(countdownTimer);
        return;
    }

    // Переводим оставшиеся миллисекунды в дни, часы, минуты и секунды
    const seconds = Math.floor(diff / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    // Выводим значения на страницу
    cdDays.textContent = days;
    cdHours.textContent = pad(hours);
    cdMinutes.textContent = pad(minutes);
    cdSeconds.textContent = pad(secs);
}

// Запускаем таймер: обновляем раз в секунду и сразу отрисовываем первый кадр
const countdownTimer = setInterval(renderCountdown, 1000);
renderCountdown();

// ===== Счётчик подписей =====

// Возвращает количество подписей.
// Пока используется стартовое значение на клиенте,
// при подключении сервера оно будет приходить с сервера.
function getSigners() {
    return START_SIGNERS;
}

// Текущее количество подписей (меняется при нажатии на кнопку)
let signers = getSigners();
// Признак того, что пользователь уже подписал инициативу
let hasSigned = false;

// Обновляет число, прогресс-бар, подсказку и состояние кнопки подписи
function renderSigners() {
    // Не даём прогресс-бару выйти за пределы цели
    const limited = Math.min(signers, SIGNERS_GOAL);
    signersCount.textContent = limited;
    progressBar.style.width = (limited / SIGNERS_GOAL) * 100 + '%';

    // Подсказка о том, сколько подписей осталось до цели
    const left = SIGNERS_GOAL - limited;
    signersHint.textContent = left > 0
        ? 'Осталось собрать ' + left + ' подписей'
        : 'Цель по подписям достигнута';

    // Если пользователь уже подписал — блокируем кнопку
    if (hasSigned) {
        signBtn.disabled = true;
        signBtn.textContent = 'Вы уже подписали';
    }
}

// Обработчик кнопки «Подписать инициативу»:
// увеличивает счётчик и запоминает подпись до перезагрузки страницы
signBtn.addEventListener('click', () => {
    if (hasSigned) {
        return;
    }
    signers += 1;
    hasSigned = true;
    // TODO: при подключении сервера отправить подпись на сервер
    renderSigners();
});

// Отрисовываем актуальные данные при загрузке страницы
renderSigners();

// ===== Форма создания инициативы =====

// Счётчик введённых символов под текстовым полем
textArea.addEventListener('input', () => {
    charCount.textContent = textArea.value.length;
});

// Проверяет заполнение формы и сообщает об успешной публикации
publishBtn.addEventListener('click', () => {
    const errors = [];
    if (!topicInput.value.trim()) {
        errors.push('заголовок инициативы');
    }
    if (!textArea.value.trim()) {
        errors.push('текст инициативы');
    }

    // Если обязательные поля пустые — просим их заполнить
    if (errors.length) {
        alert('Заполните: ' + errors.join(', ') + '.');
        return;
    }

    alert('Инициатива «' + topicInput.value.trim() + '» опубликована. Сбор подписей открыт на ' + COLLECT_DAYS + ' дней.');
});
