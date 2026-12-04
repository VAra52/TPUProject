// ===== Настройки главной страницы =====

// Сколько дней длится сбор подписей
const COLLECT_DAYS = 30;

// Цель по подписям. Нужна, чтобы посчитать ширину прогресс-бара
const VOTES_GOAL = 1000;

// ===== Элементы страницы =====

// Блок, в который будем добавлять карточки инициатив
const listElement = document.getElementById('initiatives-list');

// Сообщение на случай, если инициатив нет
const emptyState = document.getElementById('empty-state');

// Кнопка перехода на страницу создания инициативы
const createBtn = document.getElementById('create-btn');

// Красивые названия категорий.
// В JSON категория хранится строчными буквами, а на странице показываем её с заглавной.
const CATEGORY_LABELS = {
    'общежитие': 'Общежитие',
    'спорт': 'Спорт',
    'наука': 'Наука',
    'творчество': 'Творчество',
    'цифровая': 'Цифровая',
    'академические': 'Академические',
    'профком': 'Профком',
};

// Запасные данные. Они нужны, если JSON не удалось загрузить,
// например когда страница открыта через file:// без локального сервера.
const FALLBACK_INITIATIVES = [
    {
        id: 1,
        name: 'толчек',
        category: 'общежитие',
        bio: 'поставьте толчки как в японии',
        nVote: 0,
        myVote: false,
        createAt: '2024-06-10T12:00:00',
    },
];

// ===== Загрузка данных =====

// Загружает инициативы из initiative.json.
// В файле может быть как один объект, так и массив объектов.
async function loadInitiatives() {
    try {
        const response = await fetch('initiative.json', { cache: 'no-store' });

        if (!response.ok) {
            throw new Error('Не удалось загрузить initiative.json');
        }

        const data = await response.json();
        return Array.isArray(data) ? data : [data];
    } catch (error) {
        // Если что-то пошло не так, показываем запасные данные
        return FALLBACK_INITIATIVES;
    }
}

// Превращает дату из JSON в понятный текст: «10 июня 2024 г.»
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

// Считает дату окончания сбора подписей.
// Если в JSON есть поле deadline, берём его.
// Если нет — прибавляем 30 дней к дате создания.
function getDeadline(initiative) {
    if (initiative.deadline) {
        return initiative.deadline;
    }

    const createdAt = new Date(initiative.createAt);

    if (Number.isNaN(createdAt.getTime())) {
        return '';
    }

    const deadline = new Date(createdAt.getTime() + COLLECT_DAYS * 24 * 60 * 60 * 1000);
    return deadline.toISOString();
}

// ===== Отрисовка карточек =====

// Создаёт одну карточку инициативы
function createInitiativeCard(initiative) {
    // В JSON количество подписей хранится в поле nVote
    const votes = Number(initiative.nVote) || 0;

    const card = document.createElement('article');
    card.className = 'card initiative-card';

    // Заголовок и категория
    const top = document.createElement('div');
    top.className = 'initiative-top';

    const title = document.createElement('h4');
    title.className = 'initiative-title';
    title.textContent = initiative.name || 'Без названия';

    const badge = document.createElement('span');
    badge.className = 'category-badge';

    const categoryKey = String(initiative.category || '').toLowerCase();
    badge.textContent = CATEGORY_LABELS[categoryKey] || initiative.category || 'Инициатива';

    top.append(title, badge);

    // Краткое описание. Длинный текст обрезается через CSS
    const bio = document.createElement('p');
    bio.className = 'initiative-bio';
    bio.textContent = initiative.bio || 'Описание пока не добавлено.';

    // Дата публикации и дата окончания сбора подписей
    const meta = document.createElement('div');
    meta.className = 'initiative-meta';

    const created = document.createElement('span');
    created.textContent = 'Опубликовано ' + formatDate(initiative.createAt);
    meta.append(created);

    const deadlineText = formatDate(getDeadline(initiative));

    if (deadlineText) {
        const deadline = document.createElement('span');
        deadline.className = 'initiative-deadline';
        deadline.textContent = 'Сбор подписей до ' + deadlineText;
        meta.append(deadline);
    }

    // Левая часть карточки: заголовок, описание и даты
    const content = document.createElement('div');
    content.className = 'initiative-content';
    content.append(top, bio, meta);

    // Правая часть карточки: подписи, прогресс и ссылка на подробности
    const stats = document.createElement('div');
    stats.className = 'initiative-stats';

    const votesNumber = document.createElement('div');
    votesNumber.className = 'votes-number';

    const votesValue = document.createElement('span');
    // Выше цели прогресс-бар показывать не нужно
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

    // Подсказка, сколько подписей ещё не хватает
    const hint = document.createElement('p');
    hint.className = 'votes-hint';

    const left = VOTES_GOAL - Math.min(votes, VOTES_GOAL);
    hint.textContent = left > 0
        ? 'Осталось собрать ' + left + ' подписей'
        : 'Цель по подписям достигнута';

    // Ссылка открывает страницу card-more и передаёт id инициативы.
    // Именно по id страница найдёт нужные данные в JSON.
    const moreLink = document.createElement('a');
    moreLink.className = 'btn btn-more';
    moreLink.href = '../card-more/index.html?id=' + encodeURIComponent(initiative.id);
    moreLink.textContent = 'Подробнее...';

    stats.append(votesNumber, progress, hint, moreLink);
    card.append(content, stats);

    return card;
}

// Загружает инициативы и показывает их на странице
async function renderInitiatives() {
    const initiatives = await loadInitiatives();

    // Очищаем список перед новой отрисовкой
    listElement.innerHTML = '';

    initiatives.forEach((initiative) => {
        listElement.append(createInitiativeCard(initiative));
    });

    // Если инициатив нет, показываем сообщение
    emptyState.hidden = initiatives.length > 0;
}

// ===== Действия на странице =====

// Переход на страницу создания инициативы
createBtn.addEventListener('click', () => {
    window.location.href = '../create-initiative-page/index.html';
});

// Запускаем отрисовку при открытии страницы
renderInitiatives();
