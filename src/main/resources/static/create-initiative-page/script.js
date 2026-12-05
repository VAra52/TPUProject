// ===== Настройки =====
const COLLECT_DAYS = 30;
const SIGNERS_GOAL = 200;

// ===== Элементы страницы =====
const cdDays = document.getElementById('cd-days');
const cdHours = document.getElementById('cd-hours');
const cdMinutes = document.getElementById('cd-minutes');
const cdSeconds = document.getElementById('cd-seconds');
const countdownBox = document.getElementById('countdown');

const signersCount = document.getElementById('signers-count');
const progressBar = document.getElementById('progress-bar');
const signersHint = document.getElementById('signers-hint');
const signBtn = document.getElementById('sign-btn');

const topicInput = document.getElementById('topic');
const categorySelect = document.getElementById('my-select');
const textArea = document.getElementById('initiative-text');
const charCount = document.getElementById('char-count');
const publishBtn = document.getElementById('publish-btn');
const publishError = document.getElementById('publish-error');

// ===== Таймер (предпросмотр 30 дней) =====
const deadline = Date.now() + COLLECT_DAYS * 24 * 60 * 60 * 1000;

function pad(value) {
    return String(value).padStart(2, '0');
}

function renderCountdown() {
    const diff = deadline - Date.now();

    if (diff <= 0) {
        countdownBox.classList.add('is-finished');
        countdownBox.innerHTML = '<div class="countdown-cell" style="grid-column: 1 / -1"><span class="countdown-value">Время сбора подписей истекло</span></div>';
        clearInterval(countdownTimer);
        return;
    }

    const seconds = Math.floor(diff / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    cdDays.textContent = days;
    cdHours.textContent = pad(hours);
    cdMinutes.textContent = pad(minutes);
    cdSeconds.textContent = pad(secs);
}

const countdownTimer = setInterval(renderCountdown, 1000);
renderCountdown();

// ===== Блок подписей (пока предпросмотр) =====
signersCount.textContent = '0';
progressBar.style.width = '0%';
signersHint.textContent = 'Осталось собрать ' + SIGNERS_GOAL + ' подписей';
signBtn.disabled = true;
signBtn.textContent = 'Доступно после публикации';

// ===== Счётчик символов =====
textArea.addEventListener('input', () => {
    charCount.textContent = textArea.value.length;
});

// ===== Публикация =====
function showError(message) {
    publishError.textContent = message;
    publishError.hidden = false;
}

publishBtn.addEventListener('click', async () => {
    const title = topicInput.value.trim();
    const description = textArea.value.trim();
    const category = categorySelect.value;

    publishError.hidden = true;

    if (title.length < 3) {
        showError('Заголовок должен быть от 3 до 120 символов.');
        return;
    }
    if (title.length > 120) {
        showError('Заголовок длиннее 120 символов.');
        return;
    }
    if (description.length < 10) {
        showError('Описание должно быть не короче 10 символов.');
        return;
    }

    const originalText = publishBtn.textContent;
    publishBtn.disabled = true;
    publishBtn.textContent = 'Публикуем...';

    try {
        const response = await apiFetch('/initiatives', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, description, category })
        });

        if (!response.ok) {
            let message = 'Не удалось опубликовать инициативу.';
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (error) {
                // тело не JSON
            }
            showError(message);
            return;
        }

        // Инициатива создана — открываем её карточку.
        const created = await response.json();
        window.location.href = '../card-more/index.html?id=' + encodeURIComponent(created.id);
    } catch (error) {
        if (error.message === 'unauthorized') {
            return;
        }
        showError('Сервер недоступен. Проверьте подключение.');
    } finally {
        publishBtn.disabled = false;
        publishBtn.textContent = originalText;
    }
});