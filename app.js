
const input = document.getElementById('message');
const messages = document.getElementById('messages');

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

function add(text, className) {
  const p = document.createElement('p');
  p.className = 'bubble ' + className;
  p.textContent = text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
}

function speak(text) {
  if (!voiceEnabled || !('speechSynthesis' in window)) return;

  speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  utterance.rate = 1;
  utterance.pitch = 1.05;

  speechSynthesis.speak(utterance);
}

async function send() {
  const message = input.value.trim();

  if (!message || busy) return;

  add(message, 'user');
  input.value = '';
  busy = true;

  const sendButton = document.getElementById('send');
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
      body: JSON.stringify({ message })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || data.message || 'Ошибка соединения');
    }

    const reply =
      data.reply ||
      data.response ||
      data.choices?.[0]?.message?.content;

    if (!reply) {
      throw new Error('ИИ вернул пустой ответ');
    }

    lastReply = String(reply).trim();
    waiting.textContent = lastReply;

    messages.scrollTop = messages.scrollHeight;
    speak(lastReply);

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

document.getElementById('send').addEventListener('click', send);

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') send();
});

/* Автоматическая озвучка */
voiceToggle.addEventListener('click', () => {
  voiceEnabled = !voiceEnabled;

  voiceToggle.textContent = voiceEnabled
    ? '🔊 Озвучивать ответы: вкл.'
    : '🔊 Озвучивать ответы: выкл.';

  voiceToggle.classList.toggle('active', voiceEnabled);
  voiceToggle.setAttribute('aria-pressed', String(voiceEnabled));

  if (!voiceEnabled && 'speechSynthesis' in window) {
    speechSynthesis.cancel();
  } else if (voiceEnabled) {
    speak(lastReply);
  }
});

/* Голосовой разговор */
function stopListening() {
  listening = false;

  if (recognition) {
    recognition.stop();
    recognition = null;
  }

  listenToggle.textContent = '🎙️ Голосовой разговор: выкл.';
  listenToggle.classList.remove('active');
  listenToggle.setAttribute('aria-pressed', 'false');
}

function startListening() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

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

    if (spokenText && !busy) {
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
      listenToggle.textContent =
        '🎙️ Голосовой разговор: выкл.';
      listenToggle.classList.remove('active');
      listenToggle.setAttribute('aria-pressed', 'false');
    }
  };

  try {
    recognition.start();

    listening = true;
    listenToggle.textContent =
      '🎙️ Завершить голосовой разговор';
    listenToggle.classList.add('active');
    listenToggle.setAttribute('aria-pressed', 'true');

  } catch (error) {
    console.error(error);
    stopListening();
    alert('Не удалось включить микрофон. Попробуй ещё раз.');
  }
}

listenToggle.addEventListener('click', () => {
  if (listening) {
    stopListening();
  } else {
    startListening();
  }
});

/* Шторка образов */
function openDrawer() {
  outfitDrawer.classList.add('open');
  outfitDrawer.setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  outfitDrawer.classList.remove('open');
  outfitDrawer.setAttribute('aria-hidden', 'true');
}

outfitOpen.addEventListener('click', openDrawer);
outfitClose.addEventListener('click', closeDrawer);

outfitDrawer.addEventListener('click', (event) => {
  if (event.target === outfitDrawer) {
    closeDrawer();
  }
});

/* Загрузка картинок с обоими вариантами расширения */
function loadHikariImage(number) {
  const base = `images/hikari_outfit_${number}`;
  const extensions = ['png', 'PNG'];
  let attempt = 0;

  hikariImage.onerror = () => {
    attempt++;

    if (attempt < extensions.length) {
      hikariImage.src = `${base}.${extensions[attempt]}`;
    } else {
      console.error('Не удалось загрузить образ Хикари:', base);
    }
  };

  hikariImage.src = `${base}.${extensions[attempt]}`;
}

/* Проверка начального изображения */
hikariImage.onerror = () => {
  hikariImage.onerror = null;
  hikariImage.src = 'images/hikari_outfit_1.PNG';
};

/* Переключение нарядов */
document.querySelectorAll('.outfit-option').forEach((button) => {
  button.addEventListener('click', () => {
    const number = button.dataset.outfit;
    loadHikariImage(number);
    closeDrawer();
  });
});
loadHikariImage(1);