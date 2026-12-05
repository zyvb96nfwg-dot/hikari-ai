
const input = document.getElementById('message');
const messages = document.getElementById('messages');
const sendButton = document.getElementById('send');

const WORKER_URL = 'https://steep-sun-bcad.699yzftv9w.workers.dev';

let lastReply = 'Привет! Я Хикари ✨';
let busy = false;
let voiceEnabled = false;
let listening = false;
let recognition = null;
let currentAudio = null;
let currentAudioUrl = null;

const voiceToggle = document.getElementById('voiceToggle');
const listenToggle = document.getElementById('listenToggle');
const outfitOpen = document.getElementById('outfitOpen');
const outfitClose = document.getElementById('outfitClose');
const outfitDrawer = document.getElementById('outfitDrawer');
const hikariImage = document.getElementById('hikari-image');

function add(text, className) {
  if (!messages) return;

  const p = document.createElement('p');
  p.className = 'bubble ' + className;
  p.textContent = text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
}

function stopAudio() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }

  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
}

function makeAudioButton(container, audioBase64) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '▶ Слушать Хикари';

  button.addEventListener('click', async () => {
    try {
      stopAudio();

      const binary = atob(audioBase64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      const blob = new Blob([bytes], { type: 'audio/mpeg' });
      currentAudioUrl = URL.createObjectURL(blob);
      currentAudio = new Audio(currentAudioUrl);

      button.textContent = '⏳ Загружаю голос…';
      await currentAudio.play();
      button.textContent = '▶ Повторить голос';

      currentAudio.onended = () => {
        button.textContent = '▶ Слушать ещё раз';
      };
    } catch (error) {
      button.textContent = 'Не удалось воспроизвести. Нажми ещё раз.';
      console.error('Hikari audio error:', error);
    }
  });

  container.appendChild(button);
}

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
        voice: voiceEnabled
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
    waiting.textContent = lastReply;

    if (voiceEnabled && data.audio) {
      makeAudioButton(waiting, data.audio);
    } else if (voiceEnabled) {
      const note = document.createElement('span');
      note.textContent =
        ' Ошибка ElevenLabs: ' +
        (data.audioError || 'Причина пока не определена');
      waiting.appendChild(note);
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

if (voiceToggle) {
  voiceToggle.addEventListener('click', () => {
    voiceEnabled = !voiceEnabled;

    voiceToggle.textContent = voiceEnabled
      ? '🔊 Озвучивать ответы: вкл.'
      : '🔊 Озвучивать ответы: выкл.';

    voiceToggle.classList.toggle('active', voiceEnabled);
    voiceToggle.setAttribute('aria-pressed', String(voiceEnabled));

    if (!voiceEnabled) stopAudio();
  });
}

function stopListening() {
  listening = false;

  if (recognition) {
    recognition.stop();
    recognition = null;
  }

  if (listenToggle) {
    listenToggle.textContent = '🎙️ Голосовой разговор: выкл.';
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
        listenToggle.textContent = '🎙️ Голосовой разговор: выкл.';
        listenToggle.classList.remove('active');
        listenToggle.setAttribute('aria-pressed', 'false');
      }
    }
  };

  try {
    recognition.start();
    listening = true;

    if (listenToggle) {
      listenToggle.textContent = '🎙️ Завершить голосовой разговор';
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

function loadHikariImage(number) {
  if (!hikariImage) return;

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

if (hikariImage) {
  loadHikariImage(1);
}

document.querySelectorAll('.outfit-option').forEach((button) => {
  button.addEventListener('click', () => {
    const number = button.dataset.outfit;
    loadHikariImage(number);
    closeDrawer();
  });
});
