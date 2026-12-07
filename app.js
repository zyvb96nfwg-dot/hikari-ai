
const input = document.getElementById('message');
const messages = document.getElementById('messages');
const sendButton = document.getElementById('send');

const WORKER_URL = 'https://steep-sun-bcad.699yzftv9w.workers.dev';

let lastReply = 'Привет! Я Хикари ✨';
let busy = false;
let voiceEnabled = false;
let listening = false;
let recognition = null;

const voiceToggle = document.getElementById('voiceToggle');
const listenToggle = document.getElementById('listenToggle');
const outfitOpen = document.getElementById('outfitOpen');
const outfitClose = document.getElementById('outfitClose');
const outfitDrawer = document.getElementById('outfitDrawer');
const hikariImage = document.getElementById('hikari-image');

// Постоянный ID этого браузера для отдельной памяти Хикари
function getHikariUserId() {
  const storageKey = 'hikariUserId';

  try {
    let userId = localStorage.getItem(storageKey);

    if (!userId) {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        userId = crypto.randomUUID();
      } else {
        userId = 'hikari-' +
          Date.now().toString(36) + '-' +
          Math.random().toString(36).slice(2) +
          Math.random().toString(36).slice(2);
      }

      localStorage.setItem(storageKey, userId);
    }

    return userId;
  } catch (error) {
    console.error('Не удалось сохранить ID браузера:', error);

    return 'hikari-' +
      Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2) +
      Math.random().toString(36).slice(2);
  }
}

const hikariUserId = getHikariUserId();

// Местная дата и время пользователя
function getLocalDateTime() {
  const now = new Date();
  const pad = number => String(number).padStart(2, '0');

  const offset = -now.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const offsetHours = pad(Math.floor(Math.abs(offset) / 60));
  const offsetMinutes = pad(Math.abs(offset) % 60);

  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` +
    `${sign}${offsetHours}:${offsetMinutes}`
  );
}

function add(text, className) {
  if (!messages) return;

  const p = document.createElement('p');
  p.className = 'bubble ' + className;
  p.textContent = text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
}

// Проверка планов при открытии сайта
async function checkHikariEvents() {
  try {
    const response = await fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'check_events',
        userId: hikariUserId,
        localDateTime: getLocalDateTime()
      })
    });

    if (!response.ok) return;

    const data = await response.json();

    if (data.reply && data.reply.trim()) {
      add(data.reply, 'hikari');

      if (voiceEnabled) {
        speakReply(data.reply);
      }
    }
  } catch (error) {
    console.error('Hikari event check error:', error);
  }
}

// Проверяем события после загрузки страницы
checkHikariEvents();

function stopAudio() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function speakReply(text) {
  if (!voiceEnabled || !('speechSynthesis' in window)) return;

  stopAudio();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  utterance.rate = 0.95;
  utterance.pitch = 1;

  const voices = window.speechSynthesis.getVoices();

  const siriVoice = voices.find(voice =>
    voice.name.toLowerCase().includes('siri') &&
    voice.lang.toLowerCase().startsWith('ru')
  );

  const russianVoice = voices.find(voice =>
    voice.lang.toLowerCase().startsWith('ru')
  );

  utterance.voice = siriVoice || russianVoice || null;

  window.speechSynthesis.speak(utterance);
}

// Отправка сообщения Хикари
async function send() {
  if (!input || !messages || !sendButton) return;

  const message = input.value.trim();
  if (!message || busy) return;

  add(message, 'user');
  input.value = '';
  busy = true;
  sendButton.disabled = true;

  const waiting = document.createElement('p');
  waiting.className = 'bubble hikari';
  waiting.textContent = 'Хикари думает… 💭';
  messages.appendChild(waiting);
  messages.scrollTop = messages.scrollHeight;

  try {
    const response = await fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message,
        userId: hikariUserId,
        localDateTime: getLocalDateTime()
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || data.message || 'Ошибка соединения');
    }

    const reply = data.reply ||
      data.response ||
      data.choices?.[0]?.message?.content;

    if (!reply) {
      throw new Error('ИИ вернул пустой ответ');
    }

    lastReply = String(reply).trim();

    updateHikariEmotion(message, lastReply);

    waiting.textContent = lastReply;

    if (voiceEnabled) {
      speakReply(lastReply);
    }

    messages.scrollTop = messages.scrollHeight;

  } catch (error) {
    waiting.textContent =
      'Ой, не получилось связаться с моим ИИ 😿 Попробуй ещё раз чуть позже.';
    console.error('Hikari AI error:', error);

  } finally {
    busy = false;
    sendButton.disabled = false;
    input.focus();
  }
}

if (sendButton) {
  sendButton.addEventListener('click', send);
}

if (input) {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') send();
  });
}

// Включение и выключение голоса
if (voiceToggle) {
  voiceToggle.addEventListener('click', () => {
    voiceEnabled = !voiceEnabled;

    voiceToggle.textContent = '🔊';
    voiceToggle.classList.toggle('active', voiceEnabled);
    voiceToggle.setAttribute('aria-pressed', String(voiceEnabled));

    if (voiceEnabled) {
      speakReply('Озвучивание включено!');
    } else {
      stopAudio();
    }
  });
}

// Голосовое распознавание
function stopListening() {
  listening = false;

  if (recognition) {
    recognition.stop();
    recognition = null;
  }

  if (listenToggle) {
    listenToggle.textContent = '🎙️';
    listenToggle.classList.remove('active');
    listenToggle.setAttribute('aria-pressed', 'false');
  }
}

function startListening() {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert(
      'Голосовой разговор не поддерживается этим браузером. На iPhone можно использовать диктовку клавиатуры.'
    );
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'ru-RU';
  recognition.continuous = true;
  recognition.interimResults = false;

  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (!result.isFinal) return;

    const spokenText = result[0].transcript.trim();

    if (spokenText && !busy && input) {
      input.value = spokenText;
      send();
    }
  };

  recognition.onerror = (event) => {
    console.log('Распознавание речи:', event.error);

    if (event.error === 'not-allowed') {
      alert('Разреши Safari доступ к микрофону.');
      stopListening();
    }
  };

  recognition.onend = () => {
    if (listening) {
      listening = false;

      if (listenToggle) {
        listenToggle.textContent = '🎙️';
        listenToggle.classList.remove('active');
        listenToggle.setAttribute('aria-pressed', 'false');
      }
    }
  };

  try {
    recognition.start();
    listening = true;

    if (listenToggle) {
      listenToggle.textContent = '🎙️';
      listenToggle.classList.add('active');
      listenToggle.setAttribute('aria-pressed', 'true');
    }
  } catch (error) {
    console.error(error);
    stopListening();
    alert('Не удалось включить микрофон. Попробуй ещё раз.');
  }
}

if (listenToggle) {
  listenToggle.addEventListener('click', () => {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  });
}

// Открытие и закрытие выбора образов
function openDrawer() {
  if (!outfitDrawer) return;

  outfitDrawer.classList.add('open');
  outfitDrawer.setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  if (!outfitDrawer) return;

  outfitDrawer.classList.remove('open');
  outfitDrawer.setAttribute('aria-hidden', 'true');
}

if (outfitOpen) {
  outfitOpen.addEventListener('click', openDrawer);
}

if (outfitClose) {
  outfitClose.addEventListener('click', closeDrawer);
}

if (outfitDrawer) {
  outfitDrawer.addEventListener('click', (event) => {
    if (event.target === outfitDrawer) closeDrawer();
  });
}

// Загрузка образов и эмоций Хикари
function loadHikariImage(number, emotion = '') {
  if (!hikariImage) return;

  number = Number(number);
  if (![1, 2, 3].includes(number)) return;

  hikariImage.dataset.outfit = String(number);

  const candidates = [];

  if (number === 1 && emotion) {
    candidates.push(`images/hikari_outfit_1_${emotion}.png`);
    candidates.push(`images/hikari_outfit_1_${emotion}.PNG`);
  }

  candidates.push(`images/hikari_outfit_${number}.png`);
  candidates.push(`images/hikari_outfit_${number}.PNG`);

  let attempt = 0;

  hikariImage.onerror = () => {
    attempt++;

    if (attempt < candidates.length) {
      hikariImage.src = candidates[attempt];
    } else {
      console.error('Не удалось загрузить образ Хикари:', candidates);
    }
  };

  hikariImage.src = candidates[attempt];
}

// Определение эмоции по сообщению и ответу
function chooseHikariEmotion(message, reply) {
  const text = (message + ' ' + reply).toLowerCase();

  if (/злюсь|раздраж|сердит|бесит|гнев|злой/.test(text)) return '4';

  if (/спать|сонн|устал|устала|засып|доброй ночи|спокойной ночи/.test(text)) return '5';

  if (/удив|неожидан|правда\?|серьёзно\?|серьезно\?|ого|ничего себе/.test(text)) return '1';

  if (/люблю|красивая|милая|милый|комплимент|обнимаю|скучаю|смущ/.test(text)) return '3';

  if (/ура|рад|рада|счаст|здорово|прекрасно|отлично|спасибо|хорошая новость/.test(text)) return '2';

  return '';
}

function updateHikariEmotion(message, reply) {
  if (!hikariImage) return;

  const currentOutfit = Number(hikariImage.dataset.outfit || 1);

  if (currentOutfit !== 1) return;

  const emotion = chooseHikariEmotion(message, reply);
  loadHikariImage(1, emotion);
}

// Начальный образ
if (hikariImage) {
  loadHikariImage(1);
}

// Переключение образов в боковой панели
document.querySelectorAll('.outfit-option').forEach((button) => {
  button.addEventListener('click', () => {
    const number = button.dataset.outfit;
    loadHikariImage(number);
    closeDrawer();
  });
});

// Стеклянное меню настроек
const settingsOpen = document.getElementById('settingsOpen');
const settingsMenu = document.getElementById('settingsMenu');
const settingsBackdrop = document.getElementById('settingsBackdrop');

function openSettings() {
  if (!settingsMenu || !settingsBackdrop || !settingsOpen) return;

  settingsMenu.classList.add('open');
  settingsBackdrop.classList.add('open');

  settingsMenu.setAttribute('aria-hidden', 'false');
  settingsOpen.setAttribute('aria-expanded', 'true');
}

function closeSettings() {
  if (!settingsMenu || !settingsBackdrop || !settingsOpen) return;

  settingsMenu.classList.remove('open');
  settingsBackdrop.classList.remove('open');

  settingsMenu.setAttribute('aria-hidden', 'true');
  settingsOpen.setAttribute('aria-expanded', 'false');
}

if (settingsOpen) {
  settingsOpen.addEventListener('click', () => {
    if (settingsMenu && settingsMenu.classList.contains('open')) {
      closeSettings();
    } else {
      openSettings();
    }
  });
}

if (settingsBackdrop) {
  settingsBackdrop.addEventListener('click', closeSettings);
}

// Закрываем меню после выбора пункта
if (settingsMenu) {
  settingsMenu.addEventListener('click', (event) => {
    if (event.target.closest('button')) {
      closeSettings();
    }
  });
}

// Переключение образов через стеклянное меню
const outfitPicker = document.getElementById('outfitPicker');
const settingsOutfitButton = document.getElementById('settingsOutfit');

function closeOutfitPicker() {
  if (outfitPicker) {
    outfitPicker.classList.remove('open');
    outfitPicker.setAttribute('aria-hidden', 'true');
  }

  if (settingsBackdrop) {
    settingsBackdrop.classList.remove('open');
  }
}

if (settingsOutfitButton && outfitPicker) {
  settingsOutfitButton.addEventListener('click', (event) => {
    event.stopPropagation();

    if (settingsMenu) {
      settingsMenu.classList.remove('open');
      settingsMenu.setAttribute('aria-hidden', 'true');
    }

    if (settingsOpen) {
      settingsOpen.setAttribute('aria-expanded', 'false');
    }

    outfitPicker.classList.add('open');
    outfitPicker.setAttribute('aria-hidden', 'false');

    if (settingsBackdrop) {
      settingsBackdrop.classList.add('open');
    }
  });
}

if (outfitPicker) {
  outfitPicker.addEventListener('click', (event) => {
    const option = event.target.closest('.outfit-option');
    if (!option) return;

    const outfitNumber = Number(option.dataset.outfit);

    if (outfitNumber >= 1 && outfitNumber <= 3) {
      loadHikariImage(outfitNumber);
    }

    closeOutfitPicker();
  });
}

if (settingsBackdrop) {
  settingsBackdrop.addEventListener('click', closeOutfitPicker);
}

// Подтверждение и удаление памяти Хикари
const settingsMemoryButton = document.getElementById('settingsMemory');
const memoryConfirm = document.getElementById('memoryConfirm');
const memoryDeleteYes = document.getElementById('memoryDeleteYes');
const memoryDeleteNo = document.getElementById('memoryDeleteNo');

function openMemoryConfirm() {
  if (!memoryConfirm) return;

  closeSettings();
  memoryConfirm.classList.add('open');
  memoryConfirm.setAttribute('aria-hidden', 'false');
}

function closeMemoryConfirm() {
  if (!memoryConfirm) return;

  memoryConfirm.classList.remove('open');
  memoryConfirm.setAttribute('aria-hidden', 'true');
}

if (settingsMemoryButton) {
  settingsMemoryButton.addEventListener('click', (event) => {
    event.stopPropagation();
    openMemoryConfirm();
  });
}

if (memoryDeleteNo) {
  memoryDeleteNo.addEventListener('click', closeMemoryConfirm);
}

if (memoryConfirm) {
  memoryConfirm.addEventListener('click', (event) => {
    if (event.target === memoryConfirm) {
      closeMemoryConfirm();
    }
  });
}

if (memoryDeleteYes) {
  memoryDeleteYes.addEventListener('click', async () => {
    if (memoryDeleteYes.disabled) return;

    memoryDeleteYes.disabled = true;
    const originalText = memoryDeleteYes.textContent;
    memoryDeleteYes.textContent = 'Удаляю…';

    try {
      const response = await fetch(WORKER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'очисти память',
          userId: hikariUserId,
          localDateTime: getLocalDateTime()
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || 'Ошибка удаления');
      }

      closeMemoryConfirm();
      add(data.reply || 'Память Хикари успешно очищена 💙', 'hikari');

    } catch (error) {
      console.error('Hikari memory clear error:', error);
      add('Не удалось удалить память. Попробуй ещё раз.', 'hikari');

    } finally {
      memoryDeleteYes.disabled = false;
      memoryDeleteYes.textContent = originalText;
    }
  });
}
// Управление профилем
const profileOpen = document.getElementById('profileOpen');
const profileClose = document.getElementById('profileClose');
const profileBackdrop = document.getElementById('profileBackdrop');

if (profileOpen) {
  profileOpen.addEventListener('click', () => {
    document.body.classList.add('profile-open');
  });
}

function closeProfile() {
  document.body.classList.remove('profile-open');
}

if (profileClose) {
  profileClose.addEventListener('click', closeProfile);
}

if (profileBackdrop) {
  profileBackdrop.addEventListener('click', closeProfile);
}
// Загрузка и сохранение фотографии профиля
const avatarInput = document.getElementById('profileAvatarInput');
const avatarImage = document.getElementById('profileAvatarImage');
const avatarCamera = document.getElementById('profileCamera');

function showProfileAvatar(src) {
  if (!avatarImage || !avatarCamera) return;

  avatarImage.src = src;
  avatarImage.hidden = false;
  avatarCamera.hidden = true;
}

const avatarStorageKey = 'hikariProfileAvatar_' + hikariUserId;

try {
  const savedAvatar = localStorage.getItem(avatarStorageKey);
  if (savedAvatar) showProfileAvatar(savedAvatar);
} catch (error) {
  console.warn('Не удалось загрузить фото профиля:', error);
}

if (avatarInput) {
  avatarInput.addEventListener('change', () => {
    const file = avatarInput.files && avatarInput.files[0];
    if (!file || !file.type.startsWith('image/')) return;

    const reader = new FileReader();

    reader.onload = () => {
      const photo = new Image();

      photo.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;

        const ctx = canvas.getContext('2d');
        const side = Math.min(photo.width, photo.height);
        const x = (photo.width - side) / 2;
        const y = (photo.height - side) / 2;

        ctx.drawImage(photo, x, y, side, side, 0, 0, 256, 256);

        const result = canvas.toDataURL('image/jpeg', 0.78);

        try {
          localStorage.setItem(avatarStorageKey, result);
          showProfileAvatar(result);
        } catch (error) {
          alert('Не удалось сохранить фото. Попробуй выбрать фотографию поменьше.');
        }
      };

      photo.src = reader.result;
    };

    reader.readAsDataURL(file);
  });
}
