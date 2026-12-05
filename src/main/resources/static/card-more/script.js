// ===== Настройки страницы =====

// Срок сбора подписей в днях
const COLLECT_DAYS = 30;
// Цель по подписям (верхняя граница прогресс-бара)
const SIGNERS_GOAL = 200;

// Названия категорий: ключи — то, что хранит бэкенд
const CATEGORY_LABELS = {
    dormitory: 'Общежитие',
    sport: 'Спорт',
    science: 'Наука',
    creativity: 'Творчество',
    digital: 'Цифровая',
    academic: 'Академические',
    profkom: 'Профком',
    other: 'Другое',
};

// ===== Элементы страницы =====

const layoutElement = document.getElementById('initiative-layout');
const notFoundElement = document.getElementById('not-found');

const categoryBadge = document.getElementById('initiative-category');
const statusBadge = document.getElementById('initiative-status');
const titleElement = document.getElementById('initiative-title');
const createdElement = document.getElementById('initiative-created');
const deadlineElement = document.getElementById('initiative-deadline');
const bioElement = document.getElementById('initiative-bio');

const cdDays = document.getElementById('cd-days');
const cdHours = document.getElementById('cd-hours');
const cdMinutes = document.getElementById('cd-minutes');
const cdSeconds = document.getElementById('cd-seconds');
const countdownBox = document.getElementById('countdown');

const signersCount = document.getElementById('signers-count');
const progressBar = document.getElementById('progress-bar');
const signersHint = document.getElementById('signers-hint');
const signBtn = document.getElementById('sign-btn');
const signersError = document.getElementById('signers-error');

const deleteBtn = document.getElementById('delete-btn');

// ===== Состояние =====

let current = null;      // инициатива из API
let deadlineDate = null; // дата окончания сбора подписей
let countdownTimer = null;

// ===== Вспомогательные функции =====

function pad(value) {
    return String(value).padStart(2, '0');
}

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

function getCategoryLabel(category) {
    const key = String(category || '').toLowerCase();
    return CATEGORY_LABELS[key] || 'Инициатива';
}

// Дедлайн = дата публикации + 30 дней (отдельного поля бэкенд не хранит)
function getDeadlineDate(initiative) {
    const createdAt = new Date(initiative.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
        return null;
    }
    return new Date(createdAt.getTime() + COLLECT_DAYS * 24 * 60 * 60 * 1000);
}

function isCollectionFinished() {
    return deadlineDate !== null && deadlineDate.getTime() <= Date.now();
}

function renderStatus(finished) {
    statusBadge.textContent = finished ? 'Сбор подписей завершён' : 'Сбор подписей идёт';
    statusBadge.classList.toggle('is-finished', finished);
    statusBadge.classList.toggle('is-active', !finished);
}

// Обновляет счётчик, прогресс-бар, подсказку и кнопку подписи
function renderSigners() {
    const votes = Number(current.voteCount) || 0;
    const limited = Math.min(votes, SIGNERS_GOAL);

    signersCount.textContent = limited;
    progressBar.style.width = (limited / SIGNERS_GOAL) * 100 + '%';

    const left = SIGNERS_GOAL - limited;
    signersHint.textContent = left > 0
        ? 'Осталось собрать ' + left + ' подписей'
        : 'Цель по подписям достигнута';

    if (isCollectionFinished()) {
        signBtn.disabled = true;
        signBtn.textContent = 'Сбор подписей завершён';
        return;
    }

    signBtn.disabled = false;
    signBtn.textContent = current.votedByMe
        ? 'Отменить подпись'
        : 'Подписать инициативу';
}

function showSignError(message) {
    if (!message) {
        signersError.hidden = true;
        signersError.textContent = '';
        return;
    }
    signersError.textContent = message;
    signersError.hidden = false;
}

function renderInitiative(initiative) {
    current = initiative;
    deadlineDate = getDeadlineDate(initiative);

    const name = String(initiative.title || '').trim() || 'Без названия';
    const bio = String(initiative.description || '').trim();
    const createdText = formatDate(initiative.createdAt);
    const deadlineText = deadlineDate ? formatDate(deadlineDate) : '';

    document.title = name + ' — Инициативы ТПУ';
    titleElement.textContent = name;
    categoryBadge.textContent = getCategoryLabel(initiative.category);

    createdElement.textContent = createdText
        ? 'Опубликовано ' + createdText
        : 'Дата публикации не указана';

    deadlineElement.textContent = deadlineText
        ? 'Сбор подписей до ' + deadlineText
        : 'Дата окончания не указана';

    bioElement.textContent = bio || 'Описание пока не добавлено.';
    bioElement.classList.toggle('is-empty', !bio);

    // Кнопка удаления видна только автору
    deleteBtn.hidden = !initiative.isMine;

    renderStatus(isCollectionFinished());
    renderSigners();
    startCountdown(deadlineDate);
}

// ===== Таймер сбора подписей =====

function startCountdown(deadline) {
    if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
    }

    if (!deadline) {
        countdownBox.classList.add('is-finished');
        countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Дата окончания не указана</span></div>';
        return;
    }

    function renderCountdown() {
        const diff = deadline.getTime() - Date.now();

        if (diff <= 0) {
            countdownBox.classList.add('is-finished');
            countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Время сбора подписей истекло</span></div>';
            renderStatus(true);
            renderSigners();
            clearInterval(countdownTimer);
            return;
        }

        const seconds = Math.floor(diff / 1000);
        cdDays.textContent = Math.floor(seconds / 86400);
        cdHours.textContent = pad(Math.floor((seconds % 86400) / 3600));
        cdMinutes.textContent = pad(Math.floor((seconds % 3600) / 60));
        cdSeconds.textContent = pad(seconds % 60);
    }

    renderCountdown();
    if (!countdownBox.classList.contains('is-finished')) {
        countdownTimer = setInterval(renderCountdown, 1000);
    }
}

// ===== Загрузка инициативы =====

async function loadInitiative() {
    const id = new URLSearchParams(window.location.search).get('id');

    if (!id) {
        return null;
    }

    const response = await apiFetch('/initiatives/' + encodeURIComponent(id));

    // 404 — инициативы нет; 400 — id не UUID (битая ссылка)
    if (response.status === 404 || response.status === 400) {
        return null;
    }

    if (!response.ok) {
        throw new Error('Не удалось загрузить инициативу');
    }

    return response.json();
}

function showNotFound(message) {
    document.title = 'Инициатива не найдена — Инициативы ТПУ';
    layoutElement.hidden = true;
    notFoundElement.hidden = false;

    if (message) {
        notFoundElement.querySelector('p').textContent = message;
    }
}

// ===== Подпись / отмена подписи =====

signBtn.addEventListener('click', async () => {
    if (!current || isCollectionFinished()) {
        return;
    }

    showSignError('');
    signBtn.disabled = true;

    try {
        const response = await apiFetch('/initiatives/' + encodeURIComponent(current.id) + '/vote', {
            method: current.votedByMe ? 'DELETE' : 'PUT',
        });

        if (!response.ok) {
            let message = 'Не удалось изменить подпись.';
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (error) {
                // тело не JSON
            }
            showSignError(message);
            return;
        }

        const data = await response.json();
        current.voteCount = Number(data.voteCount) || 0;
        current.votedByMe = Boolean(data.votedByMe);
        renderSigners();
    } catch (error) {
        if (error.message === 'unauthorized') {
            return;
        }
        showSignError('Сервер недоступен. Попробуйте ещё раз.');
    } finally {
        if (current && !isCollectionFinished()) {
            signBtn.disabled = false;
            signBtn.textContent = current.votedByMe
                ? 'Отменить подпись'
                : 'Подписать инициативу';
        }
    }
});

// ===== Удаление своей инициативы =====

deleteBtn.addEventListener('click', async () => {
    if (!current) {
        return;
    }

    if (!window.confirm('Удалить инициативу «' + (current.title || '') + '»? Это действие необратимо.')) {
        return;
    }

    deleteBtn.disabled = true;

    try {
        const response = await apiFetch('/initiatives/' + encodeURIComponent(current.id), {
            method: 'DELETE',
        });

        if (response.status === 204) {
            window.location.href = '../main-page/index.html';
            return;
        }

        let message = 'Не удалось удалить инициативу.';
        try {
            const data = await response.json();
            message = data.message || message;
        } catch (error) {
            // тело не JSON
        }
        window.alert(message);
    } catch (error) {
        if (error.message === 'unauthorized') {
            return;
        }
        window.alert('Сервер недоступен. Попробуйте ещё раз.');
    } finally {
        deleteBtn.disabled = false;
    }
});

// ===== Запуск =====

async function boot() {
    if (!requireAuth()) {
        return;
    }

    try {
        const initiative = await loadInitiative();

        if (!initiative) {
            showNotFound();
            return;
        }

        renderInitiative(initiative);
    } catch (error) {
        if (error.message === 'unauthorized') {
            return;
        }
        showNotFound('Не удалось загрузить инициативу. Проверьте подключение и обновите страницу.');
    }
}

boot();