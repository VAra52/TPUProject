// ===== Настройки главной страницы =====

// Сколько дней длится сбор подписей
const COLLECT_DAYS = 30;

// Цель по подписям. Нужна, чтобы посчитать ширину прогресс-бара
const VOTES_GOAL = 200;

// ===== Элементы страницы =====

const listElement = document.getElementById('initiatives-list');
const emptyState = document.getElementById('empty-state');
const createBtn = document.getElementById('create-btn');
const adminLink = document.getElementById('admin-link');

// Названия категорий. Ключи совпадают с тем, что хранит бэкенд.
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

// ===== Загрузка данных =====

// Загружает инициативы с сервера.
async function loadInitiatives() {
    const data = await apiJson('/initiatives?limit=50&offset=0');
    return Array.isArray(data.items) ? data.items : [];
}

// ===== Даты =====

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

// Дедлайн = дата публикации + 30 дней (отдельного поля бэкенд не хранит).
function getDeadline(initiative) {
    const start = new Date(initiative.publishedAt || initiative.createdAt);

    if (Number.isNaN(start.getTime())) {
        return '';
    }

    return new Date(start.getTime() + COLLECT_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

// ===== Отрисовка карточек =====

function createInitiativeCard(initiative) {
    const votes = Number(initiative.voteCount) || 0;

    const card = document.createElement('article');
    card.className = 'card initiative-card';

    const top = document.createElement('div');
    top.className = 'initiative-top';

    const title = document.createElement('h4');
    title.className = 'initiative-title';
    title.textContent = initiative.title || 'Без названия';

    const badge = document.createElement('span');
    badge.className = 'category-badge';

    const categoryKey = String(initiative.category || '').toLowerCase();
    badge.textContent = CATEGORY_LABELS[categoryKey] || 'Инициатива';

    const badges = document.createElement('div');
    badges.className = 'initiative-badges';
    badges.append(badge);

    // Свои инициативы в статусе модерации тоже видны автору — помечаем их
    if (initiative.status && initiative.status !== 'approved') {
        const statusChip = document.createElement('span');
        statusChip.className = 'status-chip is-' + initiative.status;
        statusChip.textContent = initiative.status === 'rejected' ? 'Отклонена' : 'На модерации';
        badges.append(statusChip);
    }

    top.append(title, badges);

    const bio = document.createElement('p');
    bio.className = 'initiative-bio';
    bio.textContent = initiative.description || 'Описание пока не добавлено.';

    const meta = document.createElement('div');
    meta.className = 'initiative-meta';

    const created = document.createElement('span');
    const publishedText = formatDate(initiative.publishedAt || initiative.createdAt);
    created.textContent = initiative.status === 'approved'
        ? 'Опубликовано ' + publishedText
        : 'Отправлено ' + formatDate(initiative.createdAt);
    meta.append(created);

    const deadlineText = initiative.status === 'approved' ? formatDate(getDeadline(initiative)) : '';

    if (deadlineText) {
        const deadline = document.createElement('span');
        deadline.className = 'initiative-deadline';
        deadline.textContent = 'Сбор подписей до ' + deadlineText;
        meta.append(deadline);
    }

    const content = document.createElement('div');
    content.className = 'initiative-content';
    content.append(top, bio, meta);

    const stats = document.createElement('div');
    stats.className = 'initiative-stats';

    const votesNumber = document.createElement('div');
    votesNumber.className = 'votes-number';

    const votesValue = document.createElement('span');
    votesValue.textContent = Math.min(votes, VOTES_GOAL);

    const votesGoal = document.createElement('span');
    votesGoal.className = 'votes-goal';
    votesGoal.textContent = ' / ' + VOTES_GOAL;

    votesNumber.append(votesValue, votesGoal);

    const progress = document.createElement('div');
    progress.className = 'progress';

    const progressBar = document.createElement('div');
    progressBar.className = 'progress-bar';
    progressBar.style.width = (Math.min(votes, VOTES_GOAL) / VOTES_GOAL) * 100 + '%';
    progress.append(progressBar);

    const hint = document.createElement('p');
    hint.className = 'votes-hint';

    if (initiative.status && initiative.status !== 'approved') {
        hint.textContent = initiative.status === 'rejected'
            ? 'Инициатива отклонена модератором'
            : 'Ожидает проверки модератором';
    } else {
        const left = VOTES_GOAL - Math.min(votes, VOTES_GOAL);
        hint.textContent = left > 0
            ? 'Осталось собрать ' + left + ' подписей'
            : 'Цель по подписям достигнута';
    }

    const moreLink = document.createElement('a');
    moreLink.className = 'btn btn-more';
    moreLink.href = '../card-more/index.html?id=' + encodeURIComponent(initiative.id);
    moreLink.textContent = 'Подробнее...';

    stats.append(votesNumber, progress, hint, moreLink);
    card.append(content, stats);

    return card;
}

// ===== Запуск =====

async function renderInitiatives() {
    // Нет токена — api.js отправит на регистрацию.
    if (!requireAuth()) {
        return;
    }

    listElement.innerHTML = '';

    try {
        const initiatives = await loadInitiatives();

        initiatives.forEach((initiative) => {
            listElement.append(createInitiativeCard(initiative));
        });

        emptyState.hidden = initiatives.length > 0;
    } catch (error) {
        // 401 уже обработан в apiFetch (редирект), здесь просто выходим.
        if (error.message === 'unauthorized') {
            return;
        }

        emptyState.hidden = false;
        emptyState.textContent = 'Не удалось загрузить инициативы. Попробуйте обновить страницу.';
    }
}

createBtn.addEventListener('click', () => {
    window.location.href = '../create-initiative-page/index.html';
});

// ===== Запуск =====

async function boot() {
    if (!requireAuth()) {
        return;
    }

    // Кнопка модерации только для администратора
    try {
        const me = await getMe();
        adminLink.hidden = !me.isAdmin;
    } catch (error) {
        if (error.message === 'unauthorized') {
            return;
        }
    }

    renderInitiatives();
}

boot();