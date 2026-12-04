// ===== Настройки страницы =====

// Срок сбора подписей в днях — столько же, сколько на остальных страницах
const COLLECT_DAYS = 30;
// Цель по количеству подписей (верхняя граница прогресс-бара)
const SIGNERS_GOAL = 200;
// Путь к данным инициатив на главной странице
const INITIATIVE_URL = '../main-page/initiative.json';

// Человекочитаемые названия категорий инициатив
const CATEGORY_LABELS = {
    'общежитие': 'Общежитие',
    'спорт': 'Спорт',
    'наука': 'Наука',
    'творчество': 'Творчество',
    'цифровая': 'Цифровая',
    'академические': 'Академические',
    'профком': 'Профком',
};

// Запасная копия данных: используется, если JSON не удалось загрузить
// (например, страница открыта напрямую через file://)
const FALLBACK_INITIATIVES = [
    {
        id: 1,
        name: 'толчек',
        category: 'общежитие',
        bio: 'поставьте толчки как в японии',
        nVote: 0,
        myVote: false,
        createAt: '2026-11-05T12:00:00',
    },
];

// ===== Ссылки на элементы страницы =====

// Весь блок с информацией об инициативе. Его скрываем, если инициатива не найдена
const layoutElement = document.getElementById('initiative-layout');
// Сообщение «Инициатива не найдена»
const notFoundElement = document.getElementById('not-found');

// Основная карточка инициативы
const categoryBadge = document.getElementById('initiative-category');
const statusBadge = document.getElementById('initiative-status');
const titleElement = document.getElementById('initiative-title');
const createdElement = document.getElementById('initiative-created');
const deadlineElement = document.getElementById('initiative-deadline');
const bioElement = document.getElementById('initiative-bio');

// Ячейки таймера обратного отсчёта
const cdDays = document.getElementById('cd-days');
const cdHours = document.getElementById('cd-hours');
const cdMinutes = document.getElementById('cd-minutes');
const cdSeconds = document.getElementById('cd-seconds');
const countdownBox = document.getElementById('countdown');

// Элементы блока со счётчиком подписей
const signersCount = document.getElementById('signers-count');
const progressBar = document.getElementById('progress-bar');
const signersHint = document.getElementById('signers-hint');
const signBtn = document.getElementById('sign-btn');

// ===== Вспомогательные функции =====

// Добавляет ведущий ноль к числам меньше 10 (7 -> "07")
function pad(value) {
    return String(value).padStart(2, '0');
}

// Приводит дату к виду «10 июня 2024 г.»
function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

// Возвращает дату окончания сбора подписей:
// готовый дедлайн из данных или дату публикации + 30 дней
function getDeadlineDate(initiative) {
    if (initiative.deadline) {
        const deadline = new Date(initiative.deadline);
        if (!Number.isNaN(deadline.getTime())) {
            return deadline;
        }
    }

    const createdAt = new Date(initiative.createAt);
    if (Number.isNaN(createdAt.getTime())) {
        return null;
    }

    return new Date(createdAt.getTime() + COLLECT_DAYS * 24 * 60 * 60 * 1000);
}

// Возвращает название категории для показа пользователю
function getCategoryLabel(category) {
    const key = String(category || '').toLowerCase();
    return CATEGORY_LABELS[key] || category || 'Инициатива';
}

// Ищет инициативу по id.
// Например, если в адресе написано ?id=1, вернёт инициативу с id = 1.
// Если такой инициативы нет, вернёт null.
function findInitiativeById(list, id) {
    return list.find((initiative) => String(initiative.id) === String(id)) || null;
}

// Загружает инициативу из initiative.json.
// Нужный id берём из адреса страницы: card-more/index.html?id=1
async function loadInitiative() {
    const requestedId = new URLSearchParams(window.location.search).get('id');

    let list;

    try {
        const response = await fetch(INITIATIVE_URL, { cache: 'no-store' });

        if (!response.ok) {
            throw new Error('Не удалось загрузить initiative.json');
        }

        const data = await response.json();
        list = Array.isArray(data) ? data : [data];

        if (!list.length) {
            throw new Error('Список инициатив пуст');
        }
    } catch (error) {
        // Если JSON недоступен, используем запасные данные
        list = FALLBACK_INITIATIVES;
    }

    // Если id не указан, показываем первую инициативу.
    // Так страницу можно открыть напрямую, без ссылки с главной.
    if (requestedId === null) {
        return list[0];
    }

    return findInitiativeById(list, requestedId);
}

// ===== Состояние инициативы =====

let signers = 0;
let hasSigned = false;

// ===== Отрисовка инициативы =====

// Проверяет, завершён ли сбор подписей
function isCollectionFinished(deadline) {
    return deadline instanceof Date && deadline.getTime() <= Date.now();
}

// Обновляет бейдж и поле статуса сбора подписей
function renderStatus(finished) {
    statusBadge.textContent = finished ? 'Сбор подписей завершён' : 'Сбор подписей идёт';
    statusBadge.classList.toggle('is-finished', finished);
    statusBadge.classList.toggle('is-active', !finished);
}

// Выводит на страницу полную информацию об инициативе
function renderInitiative(initiative) {
    const name = String(initiative.name || '').trim() || 'Без названия';
    const category = getCategoryLabel(initiative.category);
    const bio = String(initiative.bio || '').trim();
    const createdText = formatDate(initiative.createAt);
    const deadline = getDeadlineDate(initiative);
    const deadlineText = deadline ? formatDate(deadline) : '';

    // Заголовок страницы и название инициативы
    document.title = name + ' — Инициативы ТПУ';
    titleElement.textContent = name;

    // Категория
    categoryBadge.textContent = category;

    // Даты публикации и окончания сбора подписей
    createdElement.textContent = createdText ? 'Опубликовано ' + createdText : 'Дата публикации не указана';

    deadlineElement.textContent = deadlineText
        ? 'Сбор подписей до ' + deadlineText
        : 'Дата окончания не указана';

    // Описание инициативы
    bioElement.textContent = bio || 'Описание пока не добавлено.';
    bioElement.classList.toggle('is-empty', !bio);

    // Количество подписей и признак голоса пользователя
    signers = Number(initiative.nVote) || 0;
    hasSigned = Boolean(initiative.myVote);

    renderStatus(isCollectionFinished(deadline));
    renderSigners();
    startCountdown(deadline);
}

// ===== Таймер сбора подписей =====

let countdownTimer = null;

// Запускает отсчёт до указанной даты
function startCountdown(deadline) {
    if (countdownTimer) {
        clearInterval(countdownTimer);
    }

    if (!deadline) {
        countdownBox.classList.add('is-finished');
        countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Дата окончания не указана</span></div>';
        return;
    }

    // Пересчитывает оставшееся время и выводит его в ячейки таймера
    function renderCountdown() {
        const diff = deadline.getTime() - Date.now();

        // Если время вышло — показываем сообщение и останавливаем таймер
        if (diff <= 0) {
            countdownBox.classList.add('is-finished');
            countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Время сбора подписей истекло</span></div>';
            renderStatus(true);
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

    renderCountdown();
    if (!countdownBox.classList.contains('is-finished')) {
        countdownTimer = setInterval(renderCountdown, 1000);
    }
}

// ===== Счётчик подписей =====

// Обновляет число, прогресс-бар, подсказку и состояние кнопки
function renderSigners() {
    // Не даём счётчику и прогресс-бару выйти за пределы цели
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
    } else {
        signBtn.disabled = false;
        signBtn.textContent = 'Подписать инициативу';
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

// ===== Запуск страницы =====

// Показывает сообщение, если инициатива с таким id не найдена
function showNotFound() {
    document.title = 'Инициатива не найдена — Инициативы ТПУ';
    layoutElement.hidden = true;
    notFoundElement.hidden = false;
}

// Загружаем инициативу и показываем её.
// Если инициативы с нужным id нет, показываем сообщение об ошибке.
loadInitiative().then((initiative) => {
    if (!initiative) {
        showNotFound();
        return;
    }

    renderInitiative(initiative);
});
