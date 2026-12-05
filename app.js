
const input = document.getElementById('message');
const messages = document.getElementById('messages');
const WORKER_URL = 'https://steep-sun-bcad.699yzftv9w.workers.dev';

let lastReply = 'Привет! Я Хикари ✨';
let busy = false;

function add(text, className) {
  const p = document.createElement('p');
  p.className = 'bubble ' + className;
  p.textContent = text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
}

async function send() {
  const message = input.value.trim();
  if (!message || busy) return;

  add(message, 'user');
  input.value = '';
  busy = true;

  const sendButton = document.getElementById('send');
  if (sendButton) sendButton.disabled = true;

  const waiting = document.createElement('p');
  waiting.className = 'bubble hikari';
  waiting.textContent = 'Хикари думает… 💭';
  messages.appendChild(waiting);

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

    const reply = data.reply || data.response || data.choices?.[0]?.message?.content;
    if (!reply) throw new Error('ИИ вернул пустой ответ');

    lastReply = String(reply).trim();
    waiting.textContent = lastReply;
  } catch (error) {
    waiting.textContent = 'Ой, не получилось связаться с моим ИИ 😿 Попробуй ещё раз чуть позже.';
    console.error('Hikari AI error:', error);
  } finally {
    busy = false;
    if (sendButton) sendButton.disabled = false;
    input.focus();
  }
}

document.getElementById('send').onclick = send;
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') send();
});

document.getElementById('voice').onclick = () => {
  if (!('speechSynthesis' in window)) {
    alert('Озвучивание не поддерживается этим браузером');
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(lastReply);
  utterance.lang = 'ru-RU';
  speechSynthesis.speak(utterance);
};

document.getElementById('listen').onclick = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('Голосовой ввод недоступен. Используй диктовку клавиатуры iPhone.');
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = 'ru-RU';
  recognition.onresult = (event) => {
    input.value = event.results[0][0].transcript;
    send();
  };
  recognition.start();
};
function changeOutfit(number) {
  const image = document.getElementById("hikari-image");

  if (!image) return;

  image.src = `images/hikari_outfit_${number}.png`;
}