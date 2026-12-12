
const input = document.getElementById('message');
const messages = document.getElementById('messages');
const attachButton = document.getElementById('attachButton');
const fileInput = document.getElementById('fileInput');

let selectedImage = null;
let selectedImageName = '';

const WORKER_URL = 'https://steep-sun-bcad.699yzftv9w.workers.dev';

let lastReply = 'Привет! Я Хикари';
let busy = false;
let voiceEnabled = false;
let listening = false;
let recognition = null;

const voiceToggle = document.getElementById('voiceToggle');
const listenToggle = document.getElementById('listenToggle');
const hikariImage = document.getElementById('hikari-image');

// Постоянный ID этого браузера
function getHikariUserId() {
  const storageKey = 'hikariUserId';

  try {
    let userId = localStorage.getItem(storageKey);

    if (!userId) {
      userId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'hikari-' + Date.now().toString(36) +
          '-' + Math.random().toString(36).slice(2);

      localStorage.setItem(storageKey, userId);
    }

    return userId;
  } catch (error) {
    console.error('Ошибка ID браузера:', error);
    return 'hikari-' + Date.now().toString(36);
  }
}

const hikariUserId = getHikariUserId();

// Локальное хранилище Хикари — только этот браузер и устройство
const HIKARI_DB_NAME = 'HikariLocalData';
const HIKARI_DB_VERSION = 2;
let hikariDBPromise = null;


function openHikariDB() {
  if (hikariDBPromise) return hikariDBPromise;

  hikariDBPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB не поддерживается браузером'));
      return;
    }

    const request = indexedDB.open(HIKARI_DB_NAME, HIKARI_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      // Существующее хранилище изображений и фрагментов кода
      if (!db.objectStoreNames.contains('artifacts')) {
        const store = db.createObjectStore('artifacts', {
          keyPath: 'id'
        });

        store.createIndex('type', 'type', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }

      // Полноценные проекты
      if (!db.objectStoreNames.contains('projects')) {
        const projects = db.createObjectStore('projects', {
          keyPath: 'id'
        });

        projects.createIndex('updatedAt', 'updatedAt', {
          unique: false
        });
      }

      // История версий проектов
      if (!db.objectStoreNames.contains('versions')) {
        const versions = db.createObjectStore('versions', {
          keyPath: 'id'
        });

        versions.createIndex('projectId', 'projectId', {
          unique: false
        });

        versions.createIndex('createdAt', 'createdAt', {
          unique: false
        });
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onversionchange = () => {
        db.close();
        hikariDBPromise = null;
      };

      resolve(db);
    };

    request.onerror = () => {
      hikariDBPromise = null;
      reject(request.error);
    };
  });

  return hikariDBPromise;
}


// Сохранение изображения или кода
async function saveLocalArtifact(artifact) {
  try {
    const db = await openHikariDB();

    const record = {
      ...artifact,
      id: typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : 'artifact-' + Date.now() + '-' + Math.random(),
      createdAt: Date.now()
    };

    await new Promise((resolve, reject) => {
      const transaction = db.transaction('artifacts', 'readwrite');

      transaction.objectStore('artifacts').add(record);

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

    return record;
  } catch (error) {
    console.error('Не удалось сохранить материал Хикари:', error);
    return null;
  }
}

// Получение последнего сохранённого материала нужного типа
async function getLatestLocalArtifact(type) {
  try {
    const db = await openHikariDB();

    const records = await new Promise((resolve, reject) => {
      const transaction = db.transaction('artifacts', 'readonly');
      const request = transaction.objectStore('artifacts').getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });

    return records
      .filter(record => record.type === type)
      .sort((a, b) => b.createdAt - a.createdAt)[0] || null;

  } catch (error) {
    console.error('Не удалось получить материалы Хикари:', error);
    return null;
  }
}


// ==========================================
// ИСХОДНИК И РАБОЧАЯ ВЕРСИЯ ИЗОБРАЖЕНИЯ
// ==========================================

const HIKARI_ORIGINAL_IMAGE_KEY = 'hikariOriginalImageId';
const HIKARI_WORKING_IMAGE_KEY = 'hikariWorkingImageId';

// Получение изображения по его ID
async function getLocalArtifactById(id) {
  if (!id) return null;

  try {
    const db = await openHikariDB();

    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('artifacts', 'readonly');
      const request = transaction.objectStore('artifacts').get(id);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error('Не удалось получить изображение:', error);
    return null;
  }
}

// Получение исходной фотографии
async function getOriginalImage() {
  try {
    const id = localStorage.getItem(HIKARI_ORIGINAL_IMAGE_KEY);
    if (!id) return null;

    return await getLocalArtifactById(id);
  } catch (error) {
    console.warn('Не удалось получить исходное изображение:', error);
    return null;
  }
}

// Получение последней рабочей версии
async function getWorkingImage() {
  try {
    const id = localStorage.getItem(HIKARI_WORKING_IMAGE_KEY);
    if (!id) return null;

    return await getLocalArtifactById(id);
  } catch (error) {
    console.warn('Не удалось получить рабочее изображение:', error);
    return null;
  }
}

// Назначение нового исходника

function setOriginalImageId(id) {
  if (!id) return;

  try {
    localStorage.setItem(HIKARI_ORIGINAL_IMAGE_KEY, id);
    localStorage.setItem(HIKARI_WORKING_IMAGE_KEY, id);
  } catch (error) {
    console.warn('Не удалось сохранить ID исходного изображения:', error);
  }
}

// Назначение новой рабочей версии
function setWorkingImageId(id) {
  if (!id) return;

  try {
    localStorage.setItem(HIKARI_WORKING_IMAGE_KEY, id);
  } catch (error) {
    console.warn('Не удалось сохранить ID рабочей версии:', error);
  }
}



// ==========================================
// ЛОКАЛЬНЫЕ ПРОЕКТЫ ХИКАРИ
// ==========================================

const HIKARI_CURRENT_PROJECT_KEY = 'hikariCurrentProjectId';

const HIKARI_MAX_PROJECT_FILES = 20;
const HIKARI_MAX_PROJECT_FILE_SIZE = 15000;
const HIKARI_MAX_PROJECT_TOTAL_SIZE = 50000;

function makeLocalId(prefix = 'hikari') {
  return prefix + '-' + (
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Date.now().toString(36) + '-' +
        Math.random().toString(36).slice(2)
  );
}

function normalizeProjectPath(path) {
  let result = String(path || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();

  const parts = result.split('/').filter(Boolean);

  if (
    !result ||
    result.length > 200 ||
    parts.some(part => part === '.' || part === '..')
  ) {
    throw new Error('Недопустимый путь к файлу проекта: ' + path);
  }

  return parts.join('/');
}

function languageExtension(language) {
  const map = {
    javascript: 'js',
    js: 'js',
    typescript: 'ts',
    ts: 'ts',
    python: 'py',
    py: 'py',
    html: 'html',
    css: 'css',
    json: 'json',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    csharp: 'cs',
    php: 'php',
    ruby: 'rb',
    go: 'go',
    rust: 'rs',
    swift: 'swift',
    kotlin: 'kt',
    sql: 'sql',
    bash: 'sh',
    shell: 'sh',
    yaml: 'yml',
    xml: 'xml'
  };

  return map[String(language || '').toLowerCase()] || 'txt';
}

async function getLocalProjects() {
  const db = await openHikariDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction('projects', 'readonly');
    const request = transaction.objectStore('projects').getAll();

    request.onsuccess = () => {
      resolve(
        (request.result || [])
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
    };

    request.onerror = () => reject(request.error);
  });
}

async function getCurrentLocalProject() {
  try {
    const projectId = localStorage.getItem(HIKARI_CURRENT_PROJECT_KEY);

    if (projectId) {
      const db = await openHikariDB();

      const project = await new Promise((resolve, reject) => {
        const transaction = db.transaction('projects', 'readonly');
        const request = transaction.objectStore('projects').get(projectId);

        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });

      if (project) return project;
    }

    const projects = await getLocalProjects();
    const latest = projects[0] || null;

    if (latest) {
      localStorage.setItem(HIKARI_CURRENT_PROJECT_KEY, latest.id);
    }

    return latest;
  } catch (error) {
    console.error('Ошибка загрузки проекта:', error);
    return null;
  }
}

async function saveLocalProject(project, requestText = '') {
  const files = (project.files || []).map(file => ({
    path: normalizeProjectPath(file.path),
    language: String(file.language || 'text'),
    content: String(file.content || '')
  }));

  if (files.length > HIKARI_MAX_PROJECT_FILES) {
    throw new Error('В проекте слишком много файлов.');
  }

  let totalSize = 0;
  const paths = new Set();

  for (const file of files) {
    if (file.content.length > HIKARI_MAX_PROJECT_FILE_SIZE) {
      throw new Error('Файл слишком большой: ' + file.path);
    }

    totalSize += file.content.length;

    if (paths.has(file.path)) {
      throw new Error('Повторяется путь файла: ' + file.path);
    }

    paths.add(file.path);
  }

  if (totalSize > HIKARI_MAX_PROJECT_TOTAL_SIZE) {
    throw new Error('Общий размер проекта превышает допустимый лимит.');
  }

  const db = await openHikariDB();
  const now = Date.now();

  const record = {
    id: project.id || makeLocalId('project'),
    name: String(project.name || 'Новый проект'),
    activeFile: project.activeFile || files[0]?.path || '',
    files,
    createdAt: project.createdAt || now,
    updatedAt: now
  };

  await new Promise((resolve, reject) => {
    const transaction = db.transaction(
      ['projects', 'versions'],
      'readwrite'
    );

    const projectsStore = transaction.objectStore('projects');
    const versionsStore = transaction.objectStore('versions');

    projectsStore.put(record);

    versionsStore.add({
      id: makeLocalId('version'),
      projectId: record.id,
      name: record.name,
      files: JSON.parse(JSON.stringify(files)),
      requestText: String(requestText || '').slice(0, 2000),
      createdAt: now
    });

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });

  try {
    localStorage.setItem(HIKARI_CURRENT_PROJECT_KEY, record.id);
  } catch (error) {
    console.warn('Не удалось выбрать текущий проект:', error);
  }

  return record;
}

async function getProjectVersions(projectId) {
  const db = await openHikariDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction('versions', 'readonly');
    const index = transaction.objectStore('versions').index('projectId');
    const request = index.getAll(projectId);

    request.onsuccess = () => {
      resolve(
        (request.result || [])
          .sort((a, b) => b.createdAt - a.createdAt)
      );
    };

    request.onerror = () => reject(request.error);
  });
}

async function restoreProjectVersion(versionId) {
  const db = await openHikariDB();

  const version = await new Promise((resolve, reject) => {
    const transaction = db.transaction('versions', 'readonly');
    const request = transaction.objectStore('versions').get(versionId);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });

  if (!version) {
    throw new Error('Версия проекта не найдена.');
  }

  return saveLocalProject({
    id: version.projectId,
    name: version.name,
    files: version.files
  }, 'Восстановление версии');
}

function buildLocalProjectContext(project) {
  if (!project || !Array.isArray(project.files)) return null;

  return {
    name: project.name,
    activeFile: project.activeFile,
    files: project.files.map(file => ({
      path: file.path,
      language: file.language,
      content: file.content
    }))
  };
}


// ==========================================
// ОПРЕДЕЛЕНИЕ РАБОТЫ С ПРОЕКТАМИ
// ==========================================


function isProjectWorkRequest(message, hasProject = false) {
  const text = String(message || '').trim().toLowerCase();

  if (!text) return false;

  const explicitWork =
    /(?:напиши|написать|создай|создать|разработай|разработать|добавь|добавить|измени|изменить|удали|удалить|исправь|исправить|почини|починить|перепиши|переписать|реализуй|реализовать|рефакторинг|доработай|доработать|продолжи|продолжить|подключи|подключить|обнови|обновить|замени|заменить|восстанови|восстановить)/i.test(text);

  const mentionsProject =
    /(?:код|программ|скрипт|файл|проект|сайт|приложени|функци|класс|компонент|интерфейс|backend|frontend|api|worker|html|css|javascript|python|java|typescript|php|rust|go)/i.test(text);

  // Не считаем обычные вопросы командами изменения проекта
  if (
    /^(?:объясни|объясните|расскажи|расскажите|что делает|как работает|почему работает|почему не работает)/i.test(text) &&
    !explicitWork
  ) {
    return false;
  }

  const shortContinuation =
    hasProject &&
    /^(?:а\s*)?(?:теперь\s*)?(?:добавь|измени|удали|исправь|почини|продолжи|подключи|замени|обнови|сделай|перепиши|доработай)/i.test(text);

  return (explicitWork && mentionsProject) || shortContinuation;
}


// ==========================================
// РАЗБОР ФАЙЛОВ ИЗ ОТВЕТА ХИКАРИ
// ==========================================

function extractProjectFiles(reply, existingProject = null) {
  const text = String(reply || '');
  const files = [];
  const usedPaths = new Set();

  // Формат с явным именем файла:
  // ### Файл: src/app.js
  // ```javascript
  // ...
  // ```
  const namedFileRegex =
    /###\s*Файл:\s*([^\n]+)\s*\n\s*```([^\n]*)\n([\s\S]*?)```/gi;

  let match;

  while ((match = namedFileRegex.exec(text)) !== null) {
    try {
      const path = normalizeProjectPath(match[1].trim());
      if (usedPaths.has(path)) continue;

      usedPaths.add(path);

      files.push({
        path,
        language: match[2].trim() || 'text',
        content: match[3].replace(/\n$/, '')
      });
    } catch (error) {
      console.warn('Пропущен файл проекта:', error);
    }
  }

  // Если Хикари не указала имена файлов,
  // сохраняем найденные блоки кода под понятными именами.
  if (!files.length) {
    const codeRegex = /```([\w+#.-]*)\s*\n?([\s\S]*?)```/g;

    while ((match = codeRegex.exec(text)) !== null) {
      const language = match[1] || 'text';
      const extension = languageExtension(language);

      let path = files.length === 0
        ? 'main.' + extension
        : 'file-' + (files.length + 1) + '.' + extension;

      while (usedPaths.has(path)) {
        path = 'file-' + (files.length + 1) + '.' + extension;
      }

      usedPaths.add(path);

      files.push({
        path,
        language,
        content: match[2].replace(/\n$/, '')
      });
    }
  }

  if (!files.length) return null;

  // Объединяем новые файлы с существующими.
  // Если путь совпадает, новая версия заменяет старую.
  const merged = new Map();

  if (existingProject && Array.isArray(existingProject.files)) {
    for (const file of existingProject.files) {
      merged.set(file.path, file);
    }
  }

  for (const file of files) {
    merged.set(file.path, file);
  }

  return Array.from(merged.values()).slice(
    0,
    HIKARI_MAX_PROJECT_FILES
  );
}

// Сохраняем проект после ответа Хикари
async function persistAssistantProjectFiles(reply, requestText) {
  try {
    const currentProject = await getCurrentLocalProject();

    if (!isProjectWorkRequest(requestText, Boolean(currentProject))) {
      return null;
    }

    const files = extractProjectFiles(reply, currentProject);

    if (!files) return null;

    // Не создаём новую версию, если файлы не изменились.
    const oldFiles = currentProject?.files || [];

    const unchanged =
      oldFiles.length === files.length &&
      oldFiles.every(oldFile => {
        const updated = files.find(file => file.path === oldFile.path);

        return updated &&
          updated.content === oldFile.content &&
          updated.language === oldFile.language;
      });

    if (unchanged) return currentProject;

    return await saveLocalProject({
      id: currentProject?.id || makeLocalId('project'),
      name: currentProject?.name || 'Проект Хикари',
      activeFile: files[0]?.path || '',
      files
    }, requestText);

  } catch (error) {
    console.error('Не удалось сохранить проект Хикари:', error);
    return null;
  }
}


// Местная дата и время
function getLocalDateTime() {
  const now = new Date();
  const pad = number => String(number).padStart(2, '0');

  const offset = -now.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';

  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` +
    `${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  );
}


// Учёт дневных токенов
const tokensUsedElement = document.getElementById('profileTokensUsed');
const tokensLimitElement = document.getElementById('profileTokensLimit');
const tokensRemainingElement = document.getElementById('profileTokensRemaining');
const tokensFillElement = document.getElementById('profileTokensFill');

function renderTokenStats(stats) {
  if (!stats) return;

  const used = Number(stats.used) || 0;
  const limit = Number(stats.limit) || 200000;
  const remaining = Math.max(0, Number(stats.remaining) || 0);

  const compact = number =>
    new Intl.NumberFormat('ru-RU', {
      notation: 'compact',
      maximumFractionDigits: 1
    }).format(number);

  if (tokensUsedElement) {
    tokensUsedElement.textContent = compact(used);
  }

  if (tokensLimitElement) {
    tokensLimitElement.textContent = compact(limit);
  }

  if (tokensRemainingElement) {
    tokensRemainingElement.textContent =
      'Осталось ' + remaining.toLocaleString('ru-RU') + ' токенов';
  }

  if (tokensFillElement) {
    const percent = limit > 0
      ? Math.min(100, used / limit * 100)
      : 0;

    tokensFillElement.style.width = percent + '%';
  }
}

async function loadTokenStats() {
  try {
    const response = await fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'get_token_stats',
        userId: hikariUserId
      })
    });

    const data = await readResponse(response);

    if (response.ok && data.dailyTokens) {
      renderTokenStats(data.dailyTokens);
    }
  } catch (error) {
    console.error('Ошибка загрузки токенов:', error);
  }
}


// Добавление сообщения с поддержкой блоков кода
function add(text, className = 'hikari') {
  if (!messages) return;

  const p = document.createElement('div');
  p.className = 'bubble ' + className;

  const content = String(text);
  const codeRegex = /```([\w+#.-]*)\s*\n?([\s\S]*?)```/g;

  let lastIndex = 0;
  let match;

  while ((match = codeRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const paragraph = document.createElement('div');
      paragraph.textContent = content.slice(lastIndex, match.index);
      p.appendChild(paragraph);
    }

    const language = match[1] || 'Код';
    const code = match[2].replace(/\n$/, '');
// Сохраняем код из ответов Хикари локально
if (className === 'hikari') {
  saveLocalArtifact({
    type: 'code',
    content: code,
    language,
    name: 'Код Хикари'
  });
}
    const block = document.createElement('div');
    block.className = 'code-block';

    const header = document.createElement('div');
    header.className = 'code-header';

    const label = document.createElement('span');
    label.textContent = language;

    const copyButton = document.createElement('button');
    copyButton.className = 'code-copy';
    copyButton.type = 'button';
    copyButton.textContent = '▢';

    copyButton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        copyButton.textContent = '✓';
        setTimeout(() => {
          copyButton.textContent = '▢';
        }, 1500);
      } catch (error) {
        const area = document.createElement('textarea');
        area.value = code;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        copyButton.textContent = '✓';
      }
    });

    header.append(label, copyButton);

    const pre = document.createElement('pre');
    const codeElement = document.createElement('code');

const escapedCode = code.replace(/[&<>"]/g, char => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[char]));

codeElement.innerHTML = escapedCode.replace(
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|async|await|new|class|this|true|false|null|throw|try|catch)\b|\b\d+(?:\.\d+)?\b)/g,
  token => {
    let color = 'code-keyword';

    if (/^(\/\/|\/\*)/.test(token)) color = 'code-comment';
    else if (/^["'`]/.test(token)) color = 'code-string';
    else if (/^\d/.test(token)) color = 'code-number';

    return `<span class="${color}">${token}</span>`;
  }
);

    pre.appendChild(codeElement);
    block.append(header, pre);
    p.appendChild(block);

    lastIndex = codeRegex.lastIndex;
  }

  if (lastIndex < content.length || lastIndex === 0) {
    const paragraph = document.createElement('div');
    paragraph.textContent = content.slice(lastIndex);
    p.appendChild(paragraph);
  }

    messages.appendChild(p);

    requestAnimationFrame(() => {
    scrollLastMessageToStart();
  });
}
// Безопасное чтение ответа сервера
async function readResponse(response) {
  const text = await response.text();

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { reply: text };
  }
}

// Отображение и сохранение сгенерированного или отредактированного изображения
async function addGeneratedImage(
  imageData,
  remainingImages,
  captionText = 'Готово! Вот что получилось ✨',
  options = {}
) {
  if (!messages) return;

  if (
    typeof imageData !== 'string' ||
    !/^data:image\/(jpeg|png|webp);base64,/.test(imageData)
  ) {
    throw new Error('Сервер вернул изображение в неизвестном формате');
  }

  // Сохраняем новую версию отдельно, не перезаписывая предыдущую
  let originalId = Object.prototype.hasOwnProperty.call(options, 'originalId')
  ? options.originalId
  : null;

if (!Object.prototype.hasOwnProperty.call(options, 'originalId')) {
  try {
    originalId = localStorage.getItem(HIKARI_ORIGINAL_IMAGE_KEY) || null;
  } catch (error) {
    console.warn('Не удалось прочитать ID исходного изображения:', error);
  }
}
  const savedImage = await saveLocalArtifact({
    type: 'image',
    data: imageData,
    name: 'Изображение Хикари',
    source: options.source || 'generated',
    caption: captionText,
    parentId: options.parentId || null,
    originalId,
    requestText: options.requestText || ''
  });

  // Последняя созданная версия становится рабочей
  if (savedImage && savedImage.id) {
    setWorkingImageId(savedImage.id);
  }

  const bubble = document.createElement('div');
  bubble.className = 'bubble hikari';

  const caption = document.createElement('div');
  caption.textContent = captionText;

  const image = document.createElement('img');
  image.src = imageData;
  image.alt = 'Изображение, созданное Хикари';
  image.loading = 'lazy';
  image.style.display = 'block';
  image.style.width = '100%';
  image.style.maxWidth = '420px';
  image.style.height = 'auto';
  image.style.marginTop = '10px';
  image.style.borderRadius = '12px';

  bubble.append(caption, image);

  if (Number.isFinite(Number(remainingImages))) {
    const info = document.createElement('div');
    info.textContent =
      'Осталось генераций сегодня: ' + remainingImages;
    info.style.marginTop = '8px';
    info.style.fontSize = '12px';
    info.style.opacity = '0.7';
    bubble.appendChild(info);
  }

  messages.appendChild(bubble);
  requestAnimationFrame(scrollLastMessageToStart);
}

// Проверка запланированных событий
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

    const data = await readResponse(response);

    if (data.reply && data.reply.trim()) {
      add(data.reply, 'hikari');

      if (voiceEnabled) speakReply(data.reply);
    }
  } catch (error) {
    console.error('Проверка событий:', error);
  }
}

checkHikariEvents();

// Голосовой ответ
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

  const russianVoice = voices.find(voice =>
    voice.lang.toLowerCase().startsWith('ru')
  );

  utterance.voice = russianVoice || null;
  window.speechSynthesis.speak(utterance);
}

// Система симпатии
const affinityKey = 'hikariAffinity_' + hikariUserId;
const affinityValue = document.getElementById('profileAffinityValue');
const affinityFill = document.getElementById('profileAffinityFill');

let affinity = {
  score: 10,
  lastActiveAt: Date.now()
};

function loadAffinity() {
  try {
    const saved = localStorage.getItem(affinityKey);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (
        Number.isFinite(parsed.score) &&
        Number.isFinite(parsed.lastActiveAt)
      ) {
        affinity.score = Math.max(0, Math.min(100, parsed.score));

        const inactiveDays = Math.floor(
  (Date.now() - parsed.lastActiveAt) / 86400000
);

affinity.score = Math.max(0, affinity.score - inactiveDays);
      }
    }
  } catch (error) {
    console.warn('Не удалось загрузить симпатию:', error);
  }

  affinity.lastActiveAt = Date.now();
  saveAffinity();
  renderAffinity();
}

function saveAffinity() {
  try {
    localStorage.setItem(affinityKey, JSON.stringify(affinity));
  } catch (error) {
    console.warn('Не удалось сохранить симпатию:', error);
  }
}

function renderAffinity() {
  const score = Math.round(affinity.score);

  if (affinityValue) {
    affinityValue.textContent = score + '%';
  }

  if (affinityFill) {
    affinityFill.style.width = score + '%';
  }
}

function updateAffinity(message, reply) {
  const text = (message + ' ' + (reply || '')).toLowerCase();

  const negative =
    /злюсь|раздраж|сердит|бесит|гнев|злой|обидел|обиделась|обидно|обижаюсь|надул|несправедливо|не разговариваю/.test(text);

  if (negative) {
    affinity.score = Math.max(0, affinity.score - 1);
  } else {
    let increase = 0.2;

    const praise =
      /хикари.*(милая|красивая|умная|люблю|лучшая|замечательная)|ты (милая|красивая|умная|прекрасная|замечательная)|спасибо.*(хикари|тебе)|обнимаю|скучаю/.test(text);

    const personal =
      text.length > 100 &&
      /(я чувствую|мне грустно|мне радостно|я переживаю|моя мечта|моя история|я боюсь|я счастлив|я счастлива|мне важно|я хочу поделиться)/.test(text);

    if (praise) increase += 0.8;
    if (personal) increase += 0.7;

    affinity.score = Math.min(100, affinity.score + increase);
  }

  affinity.lastActiveAt = Date.now();

  saveAffinity();
  renderAffinity();
}

loadAffinity();

// Прикрепление изображения
if (attachButton && fileInput) {
  attachButton.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Пока можно прикреплять только изображения.');
      fileInput.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('Изображение слишком большое. Максимум 5 МБ.');
      fileInput.value = '';
      return;
    }

    const reader = new FileReader();

    reader.onload = async () => {
  selectedImage = reader.result;
  selectedImageName = file.name;

  // Сохраняем загруженное изображение локально
  const savedImage = await saveLocalArtifact({
  type: 'image',
  data: reader.result,
  name: file.name,
  source: 'uploaded',
  parentId: null,
  originalId: null
});

if (savedImage && savedImage.id) {
  setOriginalImageId(savedImage.id);
}

      attachButton.textContent = '✓';
      attachButton.classList.add('active');
    };

    reader.onerror = () => {
      alert('Не удалось прочитать изображение.');
    };

    reader.readAsDataURL(file);
  });
}

// Показ изображения в сообщении
function addUserImage(imageData) {
  const bubble = document.createElement('div');
  bubble.className = 'bubble user';

  const image = document.createElement('img');
  image.src = imageData;
  image.alt = 'Прикреплённое изображение';
  image.className = 'attached-preview';

  bubble.appendChild(image);
  messages.appendChild(bubble);
  requestAnimationFrame(scrollLastMessageToStart);
}
// Подготовка фотографии для FLUX.2 Klein 4B
async function resizeImageForFlux(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const maxSize = 511;

      const scale = Math.min(
        maxSize / img.width,
        maxSize / img.height,
        1
      );

      const canvas = document.createElement('canvas');

      canvas.width = Math.max(1, Math.floor(img.width * scale));
      canvas.height = Math.max(1, Math.floor(img.height * scale));

      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Не удалось обработать изображение'));
        return;
      }

      ctx.drawImage(
        img,
        0,
        0,
        canvas.width,
        canvas.height
      );

      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };

    img.onerror = () => {
      reject(new Error('Не удалось загрузить изображение'));
    };

    img.src = dataUrl;
  });
}


// Отправка сообщения

// ==========================================
// РАСПОЗНАВАНИЕ ЗАПРОСОВ ОБ ИЗОБРАЖЕНИЯХ
// ==========================================

// Пользователь хочет создать совершенно новое изображение
function isNewImageGenerationRequest(message) {
  const text = String(message || '').trim();

  // Редактирование существующего изображения имеет приоритет
  if (isImageEditRequest(text)) {
    return false;
  }

  return (
    /^\/image(?:\s|$)/i.test(text) ||
    /(?:нарисуй|нарисовать|изобрази|изобразить)\s+/i.test(text) ||
    /(?:создай|создать|сгенерируй|сгенерировать)\s+(?:мне\s+)?(?:новую?\s+)?(?:картинк\w*|изображени\w*|рисунок\w*|иллюстраци\w*|фото)/i.test(text) ||
    /(?:сделай|сделать)\s+(?:мне\s+)?(?:новую?\s+)?(?:картинк\w*|изображени\w*|рисунок\w*|иллюстраци\w*)/i.test(text)
  );
}

// Пользователь хочет изменить существующее изображение

function isImageEditRequest(message) {
  const text = String(message || '').toLowerCase().trim();

  const hasEditIntent =
    /(?:сделай|сделать|измени|изменить|поменяй|поменять|переодень|переодеть|отредактируй|редактируй|редактировать|замени|заменить|убери|убрать|добавь|добавить|обрежь|обрезать|исправь|исправить|измени́|улучши|улучшить|перекрась|перекрасить|удали|удалить|замени́|преврати|превратить|сделай так|пусть будет)/i.test(text);

  const hasChangeDescription =
    /(?:цвет|размер|форма|вид|внешност|фон|ярче|темнее|светлее|темнее|больше|меньше|красивее|реалистичнее|стиль|текстур|материал|положение|расположени|одежд|причёск|прическ|волос|лицо|глаз|предмет|объект|детал|на фото|на изображении|в фотографии|в кадре|его|её|их|этот|эту|это|тот|ту|там)/i.test(text);

  return hasEditIntent && (hasChangeDescription || text.split(/\s+/).length >= 3);
}


// Пользователь хочет вернуться к исходной фотографии
function isOriginalImageRequest(message) {
  return /(?:с оригинала|на оригинале|вернись к оригиналу|верни оригинал|исходная фотография|исходное фото|начни заново|с самого начала)/i.test(message);
}


// Пользователь задаёт вопрос о содержимом изображения
function isImageQuestion(message) {
  const text = String(message || '').toLowerCase();

  return /(?:что изображено|что на фото|что на картинке|что на изображении|что на нём|что на ней|опиши изображение|опиши фото|опиши картинку|опиши последн\w* (?:фото|картинк\w*|изображени\w*)|какого цвета|прочитай текст|что написано|расскажи об изображении|что видно на фото)/i.test(text);
}


async function send() {
  if (!input || !messages || busy) return;

  const message = input.value.trim();

let image = selectedImage;
let baseImage = null;

const newImageRequest = isNewImageGenerationRequest(message);
const originalImageRequest = isOriginalImageRequest(message);
const editRequest = isImageEditRequest(message);
const imageQuestion = isImageQuestion(message);

// Новая генерация не должна использовать старую фотографию
if (newImageRequest && !selectedImage) {
  image = null;
}
// Для редактирования без нового вложения выбираем сохранённое изображение
else if (!selectedImage && editRequest && !imageQuestion) {
  baseImage = originalImageRequest
  ? await getOriginalImage()
  : await getWorkingImage() || await getOriginalImage();

  image = baseImage?.data || null;
}

// Для вопросов о предыдущем изображении используем рабочую версию
if (!selectedImage && !image && imageQuestion && !newImageRequest) {
  baseImage = await getWorkingImage() || await getOriginalImage();
  image = baseImage?.data || null;

  if (!image) {
    add(
      'Я пока не нашла сохранённого изображения. Загрузи фотографию, и я внимательно её рассмотрю 💙',
      'hikari'
    );
    return;
  }
}

if (!message && !image) return;

// Проверяем, ссылается ли пользователь на ранее сохранённую картинку
const asksPreviousImage =
  /(?:предыдущ|прошл|последн|сохраненн).{0,35}(?:картин|изображ|фото)|(?:картин|изображ|фото).{0,35}(?:предыдущ|прошл|последн)/i.test(message);


if (!image && asksPreviousImage) {
  const savedImage =
    await getWorkingImage() ||
    await getOriginalImage() ||
    await getLatestLocalArtifact('image');

  if (savedImage && savedImage.data) {
    baseImage = savedImage;
    image = savedImage.data;
  } else {
    add(
      'Я пока не нашла сохранённых изображений на этом устройстве. Сначала загрузи или создай картинку 💙',
      'hikari'
    );
    return;
  }
}


  if (message) add(message, 'user');
  if (image) addUserImage(image);

  input.value = '';
  selectedImage = null;
  selectedImageName = '';

  if (fileInput) fileInput.value = '';

  if (attachButton) {
    attachButton.textContent = '＋';
    attachButton.classList.remove('active');
  }

  busy = true;

  const waiting = document.createElement('p');
  waiting.className = 'bubble hikari';
  waiting.textContent = image
    ? 'Хикари рассматривает изображение… 👀'
    : 'Хикари думает… 💭';

  messages.appendChild(waiting);

  try {
    
    // Определяем, действительно ли пользователь просит создать изображение.
    // Слова «можешь», «фото» и «картинка» сами по себе ничего не запускают.
    // Определение команды генерации изображения
const explicitImageCommand = /^\/image(?:\s|$)/i.test(message);

const codeIntent =
  /(?:код|программ|скрипт|функци|алгоритм|python|javascript|typescript|java|c\+\+|c#|php|ruby|rust|golang|swift|kotlin|html|css|sql)\b/i.test(message) &&
  /(?:напиши|написать|создай|создать|разработай|разработать|исправь|исправить|объясни|объяснить|покажи|пример|сделай|сделать|write|create|build|fix|explain|show)/i.test(message);

const imageIntent =
  !codeIntent &&
  (newImageRequest ||
  (!image &&
  (
    explicitImageCommand ||

    // Прямые команды нарисовать или изобразить
    /(?:^|\s)(?:нарисуй|нарисовать|изобрази|изобразить)\b/i.test(message) ||

    // Команды создать или сгенерировать картинку
    /(?:создай|создать|сгенерируй|сгенерировать)\s+(?:мне\s+)?(?:картинк\w*|изображени\w*|рисунок\w*|иллюстраци\w*|фото)/i.test(message) ||

    // Другие формулировки
    /(?:сделай|сделать)\s+(?:мне\s+)?(?:картинк\w*|изображени\w*|рисунок\w*|иллюстраци\w*)/i.test(message) ||

    /хочу,?\s*(?:чтобы ты\s+)?(?:создала|сгенерировала|нарисовала|изобразила)/i.test(message)
  )));

// Определение редактирования прикреплённого изображения
const editImageIntent =
  Boolean(image) &&
  editRequest &&
  !newImageRequest &&
  !imageQuestion;
  
// Редактирование прикреплённого изображения
    if (editImageIntent) {
      waiting.textContent = 'Хикари аккуратно редактирует изображение… 🎨';

      const response = await fetch(WORKER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action: 'edit_image',
image: await resizeImageForFlux(image),
prompt: message,
userId: hikariUserId
        })
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.error || 'Не удалось изменить изображение');
      }

      if (!data.image) {
        throw new Error('Сервер не вернул изменённое изображение');
      }

      waiting.remove();

const parentImage =
  baseImage ||
  await getWorkingImage() ||
  await getOriginalImage();

await addGeneratedImage(
  data.image,
  data.remainingImages,
  'Готово! Я изменила изображение по твоей просьбе ✨',
  {
    source: 'edited',
    parentId: parentImage?.id || null,
    originalId: parentImage?.originalId || parentImage?.id || null,
    requestText: message
  }
);

return;
    }


    // Отдельный запрос на генерацию изображения
    if (imageIntent) {
      let prompt = message;

      if (explicitImageCommand) {
        prompt = message.replace(/^\/image\s*/i, '');
      } else {
        prompt = prompt
          .replace(/^(?:а\s*)?(?:ты\s*)?(?:можешь|могла бы|мог бы|можно ли|можно)\s*/i, '')
          .replace(/^(?:я\s+)?(?:хочу|хотел(?:а)?\s+бы|мне\s+нужна)\s*/i, '')
          .replace(/^(?:пожалуйста\s*)?(?:создай|создать|сгенерируй|сгенерировать|нарисуй|нарисовать|изобрази|изобразить|сделай|сделать)\s*/i, '')
          .replace(/^мне\s*/i, '')
          .replace(/^(?:картинку|изображение|рисунок|иллюстрацию|фото)\s*(?:с\s*)?/i, '');
      }

      prompt = prompt
        .replace(/^[\s,.:;!?—-]+/, '')
        .replace(/[\s,.:;!?—-]+$/, '')
        .trim();

      if (!prompt) {
        waiting.remove();
        add(
          'Конечно! 💙 Я умею создавать картинки. Расскажи, что именно хочешь увидеть, и я нарисую это для тебя!',
          'hikari'
        );
        return;
      }

      waiting.textContent = 'Хикари рисует для тебя… 🎨';

      const response = await fetch(WORKER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action: 'generate_image',
          prompt,
          userId: hikariUserId
        })
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.error || 'Не удалось создать изображение');
      }

      waiting.remove();

await addGeneratedImage(
  data.image,
  data.remainingImages,
  'Готово! Вот новое изображение ✨',
  {
    source: 'generated',
    parentId: null,
    originalId: null,
    requestText: message
  }
);

return;
}
    

    
    // Обычное сообщение или изображение для анализа

    // Загружаем активный проект с этого устройства
    let currentProject = null;
    let projectContext = null;

    try {
      currentProject = await getCurrentLocalProject();

      if (isProjectWorkRequest(message, Boolean(currentProject))) {
        projectContext = buildLocalProjectContext(currentProject);
      }
    } catch (error) {
      console.warn('Не удалось подготовить контекст проекта:', error);
    }

    // При необходимости подставляем предыдущий сохранённый код
    let outgoingMessage = message;


const asksPreviousCode =
  /(?:предыдущ|прошл|последн|сохраненн).{0,35}код|код.{0,35}(?:предыдущ|прошл|последн)|продолжи.{0,20}код|вернись к.{0,20}коду/i.test(message);

if (asksPreviousCode) {
  const savedCode = await getLatestLocalArtifact('code');

  if (savedCode && savedCode.content) {
    outgoingMessage +=
      '\n\nВот мой ранее сохранённый код. Используй его как контекст для выполнения просьбы:\n' +
      '```' + (savedCode.language || '') + '\n' +
      savedCode.content.slice(0, 12000) +
      '\n```';
  } else {
    outgoingMessage +=
      '\n\nНа этом устройстве пока нет сохранённого кода.';
  }
}
    const response = await fetch(WORKER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      
body: JSON.stringify({
  message: outgoingMessage || 'Посмотри на это изображение и расскажи, что на нём изображено.',
  image: image || null,
  userId: hikariUserId,
  localDateTime: getLocalDateTime(),
  projectContext: projectContext
})

    });

    const data = await readResponse(response);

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
    updateAffinity(message, lastReply);

    waiting.remove();
    add(lastReply, 'hikari');
        // Сохраняем обновлённые файлы проекта на этом устройстве
    await persistAssistantProjectFiles(lastReply, message);

    requestAnimationFrame(() => {
      fitChatToLastMessage();
    });

    if (voiceEnabled) {
      speakReply(lastReply);
    }

    scrollLastMessageToStart();

  } catch (error) {
    console.error('Hikari AI error:', error);
    waiting.textContent = error.message || 'Ой, что-то пошло не так 😿';

  } finally {
    busy = false;
  }
}

// Отправка по Enter — только один обработчик
if (input) {
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });
}

  

// Включение и выключение озвучивания
if (voiceToggle) {
  voiceToggle.addEventListener('click', () => {
    voiceEnabled = !voiceEnabled;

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
    const currentRecognition = recognition;
    recognition = null;

    try {
      currentRecognition.stop();
    } catch (error) {
      console.warn('Остановка микрофона:', error);
    }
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
      'Голосовой ввод не поддерживается этим браузером. На iPhone можно использовать диктовку клавиатуры.'
    );
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'ru-RU';
  recognition.continuous = true;
  recognition.interimResults = false;

  recognition.onresult = event => {
    const result = event.results[event.results.length - 1];

    if (!result.isFinal) return;

    const spokenText = result[0].transcript.trim();

    if (spokenText && !busy && input) {
      input.value = spokenText;
      send();
    }
  };

  recognition.onerror = event => {
    console.log('Распознавание речи:', event.error);

    if (event.error === 'not-allowed') {
      alert('Разреши Safari доступ к микрофону.');
      stopListening();
    }
  };

  recognition.onend = () => {
  recognition = null;

  if (listening) {
    setTimeout(() => {
      if (listening && !recognition) {
        startListening();
      }
    }, 500);

    return;
  }

  if (listenToggle) {
    listenToggle.textContent = '🎙️';
    listenToggle.classList.remove('active');
    listenToggle.setAttribute('aria-pressed', 'false');
  }
};

  try {
    recognition.start();
    listening = true;

    if (listenToggle) {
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

// Сохранение выбранного образа
const outfitStorageKey = 'hikariOutfit_' + hikariUserId;

function renderOutfitIndicators(number) {
  document.querySelectorAll('[data-indicator]').forEach(dot => {
    const active = Number(dot.dataset.indicator) === Number(number);
    dot.classList.toggle('active', active);
  });
}

// Загрузка образов Хикари
function loadHikariImage(number, emotion = '') {
  if (!hikariImage) return;

  number = Number(number);

  if (![1, 2, 3].includes(number)) return;

  hikariImage.dataset.outfit = String(number);
  renderOutfitIndicators(number);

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

  hikariImage.src = candidates[0];
}

// Определение эмоции

function chooseHikariEmotion(message, reply) {
  const text = (message + ' ' + reply).toLowerCase();

  // Злость и обида
  if (
    /злюсь|раздраж|сердит|бесит|гнев|злой|обидел|обиделась|обидно|обижаюсь|надул|несправедливо|не разговариваю/.test(text)
  ) return '4';

  // Удивление
  if (/удив|неожидан|правда\?|серьёзно\?|серьезно\?|ого|ничего себе/.test(text)) return '1';

  // Смущение
  if (/люблю|красивая|милая|милый|комплимент|обнимаю|скучаю|смущ/.test(text)) return '3';

  // Радость
  if (/ура|рад|рада|счаст|здорово|прекрасно|отлично|спасибо|хорошая новость/.test(text)) return '2';

  return '';
}


function updateHikariEmotion(message, reply) {
  if (!hikariImage) return;

  const currentOutfit = Number(hikariImage.dataset.outfit || 1);

  if (currentOutfit !== 1) return;

  loadHikariImage(1, chooseHikariEmotion(message, reply));
}

// Восстановление последнего выбранного образа
let savedOutfit = 1;

try {
  const storedOutfit = Number(localStorage.getItem(outfitStorageKey));

  if ([1, 2, 3].includes(storedOutfit)) {
    savedOutfit = storedOutfit;
  }
} catch (error) {
  console.warn('Не удалось загрузить выбранный образ:', error);
}

if (hikariImage) {
  loadHikariImage(savedOutfit);
}

// Элементы меню
const settingsOpen = document.getElementById('settingsOpen');
const settingsMenu = document.getElementById('settingsMenu');
const settingsBackdrop = document.getElementById('settingsBackdrop');

const outfitPicker = document.getElementById('outfitPicker');
const settingsOutfitButton = document.getElementById('settingsOutfit');

const profileOpen = document.getElementById('profileOpen');
const profileClose = document.getElementById('profileClose');
const profileBackdrop = document.getElementById('profileBackdrop');
const profileDrawer = document.getElementById('profileDrawer');

// Закрытие меню настроек
function closeSettings() {
  if (settingsMenu) {
    settingsMenu.classList.remove('open');
    settingsMenu.setAttribute('aria-hidden', 'true');
  }

  if (settingsBackdrop) {
    settingsBackdrop.classList.remove('open');
  }

  if (settingsOpen) {
    settingsOpen.setAttribute('aria-expanded', 'false');
  }
}

// Закрытие выбора образов
function closeOutfitPicker() {
  if (outfitPicker) {
    outfitPicker.classList.remove('open');
    outfitPicker.setAttribute('aria-hidden', 'true');
  }

  if (settingsBackdrop) {
    settingsBackdrop.classList.remove('open');
  }
}

// Закрытие профиля
function closeProfile() {
  document.body.classList.remove('profile-open');

  if (profileDrawer) {
    profileDrawer.setAttribute('aria-hidden', 'true');
  }
}

// Открытие профиля
function openProfile() {
  loadTokenStats();
  
  closeSettings();
  closeOutfitPicker();
  closeMemoryConfirm();

  document.body.classList.add('profile-open');

  if (profileDrawer) {
    profileDrawer.setAttribute('aria-hidden', 'false');
  }
}

if (profileOpen) {
  profileOpen.addEventListener('click', openProfile);
}

if (profileClose) {
  profileClose.addEventListener('click', closeProfile);
}

if (profileBackdrop) {
  profileBackdrop.addEventListener('click', closeProfile);
}

// Открытие настроек
function openSettings() {
  closeProfile();
  closeOutfitPicker();

  if (!settingsMenu || !settingsBackdrop) return;

  settingsMenu.classList.add('open');
  settingsBackdrop.classList.add('open');

  settingsMenu.setAttribute('aria-hidden', 'false');

  if (settingsOpen) {
    settingsOpen.setAttribute('aria-expanded', 'true');
  }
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

// Выбор образов из меню
if (settingsOutfitButton && outfitPicker) {
  settingsOutfitButton.addEventListener('click', event => {
    event.stopPropagation();

    closeSettings();
    closeProfile();

    outfitPicker.classList.add('open');
    outfitPicker.setAttribute('aria-hidden', 'false');

    if (settingsBackdrop) {
      settingsBackdrop.classList.add('open');
    }
  });
}

if (outfitPicker) {
  outfitPicker.addEventListener('click', event => {
    const option = event.target.closest('.outfit-option');

    if (!option) return;

    const number = Number(option.dataset.outfit);

    if (number >= 1 && number <= 3) {
  try {
    localStorage.setItem(outfitStorageKey, String(number));
  } catch (error) {
    console.warn('Не удалось сохранить выбранный образ:', error);
  }

  loadHikariImage(number);
}

    closeOutfitPicker();
  });
}

// Общий фон меню настроек и образов
if (settingsBackdrop) {
  settingsBackdrop.addEventListener('click', () => {
    closeSettings();
    closeOutfitPicker();
  });
}

// Закрытие меню при выборе пункта
if (settingsMenu) {
  settingsMenu.addEventListener('click', event => {
    if (event.target.closest('button')) {
      closeSettings();
    }
  });
}

// Удаление памяти Хикари
const settingsMemoryButton = document.getElementById('settingsMemory');
const memoryConfirm = document.getElementById('memoryConfirm');
const memoryDeleteYes = document.getElementById('memoryDeleteYes');
const memoryDeleteNo = document.getElementById('memoryDeleteNo');

function openMemoryConfirm() {
  if (!memoryConfirm) return;

  closeSettings();
  closeProfile();
  closeOutfitPicker();

  memoryConfirm.classList.add('open');
  memoryConfirm.setAttribute('aria-hidden', 'false');
}

function closeMemoryConfirm() {
  if (!memoryConfirm) return;

  memoryConfirm.classList.remove('open');
  memoryConfirm.setAttribute('aria-hidden', 'true');
}

if (settingsMemoryButton) {
  settingsMemoryButton.addEventListener('click', event => {
    event.stopPropagation();
    openMemoryConfirm();
  });
}

if (memoryDeleteNo) {
  memoryDeleteNo.addEventListener('click', closeMemoryConfirm);
}

if (memoryConfirm) {
  memoryConfirm.addEventListener('click', event => {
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

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.error || data.message || 'Ошибка удаления');
      }

      closeMemoryConfirm();
      add(data.reply || 'Память Хикари успешно очищена 💙', 'hikari');

    } catch (error) {
      console.error('Удаление памяти:', error);
      add('Не удалось удалить память. Попробуй ещё раз.', 'hikari');

    } finally {
      memoryDeleteYes.disabled = false;
      memoryDeleteYes.textContent = originalText;
    }
  });
}

// Загрузка фотографии профиля
const avatarInput = document.getElementById('profileAvatarInput');
const avatarImage = document.getElementById('profileAvatarImage');
const avatarCamera = document.getElementById('profileCamera');

const avatarStorageKey = 'hikariProfileAvatar_' + hikariUserId;

function showProfileAvatar(src) {
  if (!avatarImage || !avatarCamera) return;

  avatarImage.src = src;
  avatarImage.hidden = false;
  avatarCamera.hidden = true;
}

try {
  const savedAvatar = localStorage.getItem(avatarStorageKey);

  if (savedAvatar) {
    showProfileAvatar(savedAvatar);
  }
} catch (error) {
  console.warn('Загрузка фотографии профиля:', error);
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

        if (!ctx) {
          alert('Не удалось обработать фотографию.');
          return;
        }

        const side = Math.min(photo.width, photo.height);
        const x = (photo.width - side) / 2;
        const y = (photo.height - side) / 2;

        ctx.drawImage(
          photo,
          x, y, side, side,
          0, 0, 256, 256
        );

        const result = canvas.toDataURL('image/jpeg', 0.78);

        try {
          localStorage.setItem(avatarStorageKey, result);
          showProfileAvatar(result);
        } catch (error) {
          alert('Не удалось сохранить фото. Попробуй выбрать фотографию поменьше.');
        }
      };

      photo.onerror = () => {
        alert('Не удалось открыть эту фотографию.');
      };

      photo.src = reader.result;
    };

    reader.onerror = () => {
      alert('Не удалось прочитать файл фотографии.');
    };

    reader.readAsDataURL(file);
    avatarInput.value = '';
  });
}

// Закрытие открытых окон клавишей Escape
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;

  closeProfile();
  closeSettings();
  closeOutfitPicker();
  closeMemoryConfirm();

  if (listening) {
    stopListening();
  }
});
// Автоматическая смена фона дня и ночи
function updateRoomBackground() {
  const stage = document.querySelector('.stage');
  if (!stage) return;

  const hour = new Date().getHours();
  const isDay = hour >= 8 && hour < 20;

  stage.classList.toggle('day', isDay);
}

// Проверяем время при запуске и каждую минуту
updateRoomBackground();
setInterval(updateRoomBackground, 60000);

// Сворачивание и разворачивание чата
const chatPanel = document.querySelector('.chat');
let chatManuallyResized = false;
const resizeHandle = document.querySelector('.chat-resize-handle');

// Показываем последнее сообщение с самого начала
function scrollLastMessageToStart() {
  if (!messages) return;

  const lastMessage = messages.lastElementChild;
  if (!lastMessage) return;

  messages.scrollTop +=
    lastMessage.getBoundingClientRect().top -
    messages.getBoundingClientRect().top;
}

// Подгонка высоты под последнее сообщение
function fitChatToLastMessage() {
  if (!chatPanel || !messages) return;
  if (chatPanel.classList.contains('collapsed')) return;
  if (chatManuallyResized) return;

  const lastMessage = messages.lastElementChild;
  const controls = chatPanel.querySelector('.controls');

  if (!lastMessage || !controls || !resizeHandle) return;

  const styles = getComputedStyle(chatPanel);

  const padding =
    parseFloat(styles.paddingTop) +
    parseFloat(styles.paddingBottom);

  const borders =
    parseFloat(styles.borderTopWidth) +
    parseFloat(styles.borderBottomWidth);

  const gap = parseFloat(getComputedStyle(messages).gap) || 0;
  const margin =
    parseFloat(getComputedStyle(messages).marginBottom) || 0;

  const desiredHeight =
    lastMessage.getBoundingClientRect().height +
    controls.getBoundingClientRect().height +
    resizeHandle.getBoundingClientRect().height +
    padding + borders + gap + margin;

  const maxHeight = window.innerHeight * 100;

  chatPanel.style.height =
    `${Math.min(maxHeight, desiredHeight)}px`;

  chatPanel.classList.add('is-resized');

  scrollLastMessageToStart();
}

if (chatPanel) {
  // Автоматическое сворачивание
  document.addEventListener('click', event => {
  // Пока открыта наша клавиатура — чат не сворачиваем.
  if (
    document.body.classList.contains('hikari-keyboard-open') ||
    !document.body.contains(event.target)
  ) {
    return;
  }

  const target =
    event.target instanceof Element
      ? event.target
      : event.target?.parentElement;

  if (!target) return;

  if (
    target.closest('.chat') ||
    target.closest('#hikariKeyboard') ||
    target.closest('#settingsOpen') ||
    target.closest('#profileOpen') ||
    target.closest('#settingsMenu') ||
    target.closest('#outfitPicker') ||
    target.closest('#profileDrawer')
  ) {
    return;
  }

  chatPanel.style.height = '';
  chatPanel.classList.remove('is-resized');
  chatManuallyResized = false;
  chatPanel.classList.add('collapsed');
});

  // Разворачивание с подгонкой размера
  chatPanel.addEventListener('click', () => {
    if (chatPanel.classList.contains('collapsed')) {
      chatPanel.classList.remove('collapsed');

      
    }
  });
}

window.addEventListener('resize', () => {
  if (chatPanel && !chatPanel.classList.contains('collapsed')) {
    requestAnimationFrame(() => {
      fitChatToLastMessage();
    });
  }
});

// Ручное изменение высоты чата
if (chatPanel && resizeHandle) {
  const standardChatHeight =
    chatPanel.getBoundingClientRect().height;

  let startY = 0;
  let startHeight = 0;
  let activePointer = null;

  resizeHandle.addEventListener('pointerdown', event => {
    if (chatPanel.classList.contains('collapsed')) return;

    event.preventDefault();
    chatManuallyResized = true;

    activePointer = event.pointerId;
    startY = event.clientY;
    startHeight = chatPanel.getBoundingClientRect().height;

    chatPanel.classList.add('is-resized', 'is-resizing');

    resizeHandle.setPointerCapture(event.pointerId);
  });

  resizeHandle.addEventListener('pointermove', event => {
    if (activePointer !== event.pointerId) return;

    const difference = startY - event.clientY;
    const settingsButton = document.querySelector('#settingsOpen');
const profileButton = document.querySelector('#profileOpen');

const buttonsBottom = Math.max(
  settingsButton.getBoundingClientRect().bottom,
  profileButton.getBoundingClientRect().bottom
);

const chatBottom = chatPanel.getBoundingClientRect().bottom;


const difference = startY - event.clientY;

const settingsButton = document.querySelector('#settingsOpen');
const profileButton = document.querySelector('#profileOpen');

const buttonsBottom = Math.max(
  settingsButton.getBoundingClientRect().bottom,
  profileButton.getBoundingClientRect().bottom
);

const chatBottom = chatPanel.getBoundingClientRect().bottom;

// Максимальная высота до кнопок с отступом 16 px
const maxHeight = Math.max(
  0,
  chatBottom - buttonsBottom - 16
);

const newHeight = Math.min(
  maxHeight,
  Math.max(standardChatHeight, startHeight + difference)
);


    const newHeight = Math.min(
      maxHeight,
      Math.max(standardChatHeight, startHeight + difference)
    );

    chatPanel.style.height = `${newHeight}px`;

    // Оставляем последние сообщения видимыми
    messages.scrollTop = messages.scrollHeight;
  });

  function stopResize(event) {
    if (activePointer !== event.pointerId) return;

    activePointer = null;
    chatPanel.classList.remove('is-resizing');
  }

  resizeHandle.addEventListener('pointerup', stopResize);
  resizeHandle.addEventListener('pointercancel', stopResize);
}




/* =========================================
   HIKARI GLASS KEYBOARD v5
   ========================================= */

(() => {
  const input = document.getElementById('message');
  const keyboard = document.getElementById('hikariKeyboard');
  const keysContainer = document.getElementById('keyboardKeys');
  const chat = document.querySelector('.chat');

  if (!input || !keyboard || !keysContainer || !chat) {
    console.warn('Hikari keyboard: required elements not found');
    return;
  }

  if (keyboard.dataset.initialized === 'true') return;
  keyboard.dataset.initialized = 'true';

  // Клавиатура физически находится вне чата,
  // чтобы не обрезаться его стеклянным контейнером.
  document.body.appendChild(keyboard);

  let language = 'ru';
  let numbersMode = false;
  let shiftActive = false;
  let hideTimer = null;

  const layouts = {
    ru: [
      'й ц у к е н г ш щ з х',
      'ф ы в а п р о л д ж э',
      'я ч с м и т ь б ю'
    ],

    en: [
      'q w e r t y u i o p',
      'a s d f g h j k l',
      'z x c v b n m'
    ],

    numbers: [
      '1 2 3 4 5 6 7 8 9 0',
      '- / : ; ( ) $ & @ "',
      '. , ? !'
    ]
  };

  /* ---------- ПОЗИЦИЯ ---------- */

  function updateChatPosition() {
    if (keyboard.hidden) return;

    const height = keyboard.getBoundingClientRect().height;

    document.documentElement.style.setProperty(
      '--hikari-keyboard-height',
      `${height}px`
    );
  }

  /* ---------- ПОКАЗАТЬ ---------- */

  function showKeyboard() {
    if (chat.classList.contains('collapsed')) return;

    clearTimeout(hideTimer);

    keyboard.hidden = false;
    document.body.classList.add('hikari-keyboard-open');

    requestAnimationFrame(() => {
      updateChatPosition();

      requestAnimationFrame(() => {
        keyboard.classList.add('is-visible');
      });
    });
  }

  /* ---------- СКРЫТЬ ---------- */

  function hideKeyboard() {
    if (keyboard.hidden) return;

    keyboard.classList.remove('is-visible');
    document.body.classList.remove('hikari-keyboard-open');

    document.documentElement.style.removeProperty(
      '--hikari-keyboard-height'
    );

    clearTimeout(hideTimer);

    hideTimer = setTimeout(() => {
      keyboard.hidden = true;
    }, 300);

    input.blur();
  }

  /* ---------- ЗАЩИТА ОТ СВОРАЧИВАНИЯ ЧАТА ---------- */

  const keyboardEvents = [
    'pointerdown',
    'pointerup',
    'touchstart',
    'touchend',
    'click'
  ];

  keyboardEvents.forEach(type => {
    keyboard.addEventListener(type, event => {
      event.stopPropagation();

      if (
        type === 'pointerdown' &&
        event.target.closest('button')
      ) {
        event.preventDefault();
      }
    });
  });

  /* ---------- ВВОД ТЕКСТА ---------- */

  function insertText(text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;

    input.value =
      input.value.slice(0, start) +
      text +
      input.value.slice(end);

    const cursor = start + text.length;

    try {
      input.setSelectionRange(cursor, cursor);
    } catch (_) {}

    input.dispatchEvent(
      new Event('input', { bubbles: true })
    );
  }

  /* ---------- УДАЛЕНИЕ СИМВОЛА ---------- */

  function deleteCharacter() {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;

    if (start === end && start > 0) {
      input.setSelectionRange(start - 1, end);
    }

    const from = input.selectionStart;
    const to = input.selectionEnd;

    if (from === to) return;

    input.value =
      input.value.slice(0, from) +
      input.value.slice(to);

    input.setSelectionRange(from, from);

    input.dispatchEvent(
      new Event('input', { bubbles: true })
    );
  }

  /* ---------- СОЗДАНИЕ КЛАВИАТУРЫ ---------- */

  
function renderKeyboard() {
  keysContainer.replaceChildren();

  const rows = numbersMode
    ? layouts.numbers
    : layouts[language];

  rows.forEach((row, index) => {
    const rowElement = document.createElement('div');
    rowElement.className = 'keyboard-row';

    const letters = row.split(' ');
    const isLastRow = index === rows.length - 1;

    if (isLastRow) {
      const shiftButton = document.createElement('button');
      shiftButton.type = 'button';
      shiftButton.textContent = '⇧';
      shiftButton.dataset.kbAction = 'shift';
      shiftButton.setAttribute('aria-label', 'Изменить регистр');
      rowElement.appendChild(shiftButton);
    }

    letters.forEach(letter => {
      const button = document.createElement('button');
      button.type = 'button';

      const displayed = shiftActive
        ? letter.toUpperCase()
        : letter;

      button.textContent = displayed;
      button.dataset.key = displayed;
      rowElement.appendChild(button);
    });

    if (isLastRow) {
      const backspaceButton = document.createElement('button');
      backspaceButton.type = 'button';
      backspaceButton.textContent = '⌫';
      backspaceButton.dataset.kbAction = 'backspace';
      backspaceButton.setAttribute('aria-label', 'Удалить символ');
      rowElement.appendChild(backspaceButton);
    }

    keysContainer.appendChild(rowElement);
  });

  const bottomRow = document.createElement('div');
  bottomRow.className = 'keyboard-row keyboard-bottom-row';

  const languageButton = document.createElement('button');
  languageButton.type = 'button';
  languageButton.textContent = language === 'ru' ? 'EN' : 'РУ';
  languageButton.dataset.kbAction = 'language';

  const numbersButton = document.createElement('button');
  numbersButton.type = 'button';
  numbersButton.textContent = numbersMode ? 'АБВ' : '123';
  numbersButton.dataset.kbAction = 'numbers';

  const spaceButton = document.createElement('button');
  spaceButton.type = 'button';
  spaceButton.textContent = 'Пробел';
  spaceButton.className = 'keyboard-space';
  spaceButton.dataset.kbAction = 'space';

  const enterButton = document.createElement('button');
  enterButton.type = 'button';
  enterButton.textContent = '↵';
  enterButton.dataset.kbAction = 'enter';

  bottomRow.append(
    languageButton,
    numbersButton,
    spaceButton,
    enterButton
  );

  keysContainer.appendChild(bottomRow);

  if (!keyboard.hidden) {
    requestAnimationFrame(updateChatPosition);
  }
}


  /* ---------- СИСТЕМНАЯ КЛАВИАТУРА ---------- */

  input.readOnly = true;
  input.setAttribute('inputmode', 'none');

  keyboard.hidden = true;
  keyboard.classList.remove('is-visible');

  /* ---------- ОТКРЫТИЕ ---------- */

  input.addEventListener('click', showKeyboard);

  input.addEventListener('focus', () => {
    if (!chat.classList.contains('collapsed')) {
      showKeyboard();
    }
  });
  
  // Скрываем клавиатуру при нажатии на область сообщений.
  chat.addEventListener('click', event => {
    const target = event.target;

    // Не скрываем при нажатии на поле ввода и элементы управления.
    if (
      target.closest('#message') ||
      target.closest('#hikariKeyboard') ||
      target.closest('#attachButton') ||
      target.closest('#voiceToggle') ||
      target.closest('#listenToggle') ||
      target.closest('#fileInput') ||
      target.closest('button') ||
      target.closest('input') ||
      target.closest('textarea') ||
      target.closest('a')
    ) {
      return;
    }

    hideKeyboard();
  });


  /* ---------- НАЖАТИЯ ---------- */

  keyboard.addEventListener('click', event => {
    event.stopPropagation();

    const button = event.target.closest('button');

    if (!button) return;

    const key = button.dataset.key;
    const action = button.dataset.kbAction;

    // Обычная буква или цифра.
    if (key !== undefined) {
      insertText(key);

      if (shiftActive) {
        shiftActive = false;
        renderKeyboard();
      }

      return;
    }

    switch (action) {
      case 'language':
        numbersMode = false;
        language = language === 'ru' ? 'en' : 'ru';
        shiftActive = false;
        renderKeyboard();
        break;

      case 'numbers':
        numbersMode = !numbersMode;
        shiftActive = false;
        renderKeyboard();
        break;

      case 'shift':
        shiftActive = !shiftActive;
        renderKeyboard();
        break;

      case 'space':
        insertText(' ');
        break;

      case 'backspace':
        deleteCharacter();
        break;

      case 'hide':
        hideKeyboard();
        break;

      case 'enter':
        // Отправка через существующую форму приложения.
        if (input.form) {
          input.form.requestSubmit();
        } else {
          // Если форма не используется — передаём Enter
          // существующему обработчику приложения.
          input.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              bubbles: true,
              cancelable: true
            })
          );
        }
        break;
    }
  });

  /* ---------- ОТПРАВКА СООБЩЕНИЯ ---------- */

  if (input.form) {
    input.form.addEventListener(
      'submit',
      hideKeyboard,
      true
    );
  }

  // Дополнительное скрытие после появления
  // именно пользовательского сообщения.
  const messages = document.getElementById('messages');

  if (messages) {
    const messageObserver = new MutationObserver(records => {
      const userMessageAdded = records.some(record =>
        Array.from(record.addedNodes).some(node =>
          node.nodeType === 1 &&
          (
            node.matches?.('.bubble.user') ||
            node.querySelector?.('.bubble.user')
          )
        )
      );

      if (userMessageAdded) {
        hideKeyboard();
      }
    });

    messageObserver.observe(messages, {
      childList: true,
      subtree: true
    });
  }

  /* ---------- СВОРАЧИВАНИЕ ЧАТА ---------- */

  const chatObserver = new MutationObserver(() => {
    if (chat.classList.contains('collapsed')) {
      hideKeyboard();
    }
  });

  chatObserver.observe(chat, {
    attributes: true,
    attributeFilter: ['class']
  });

  /* ---------- ИЗМЕНЕНИЕ РАЗМЕРА ---------- */

  if (window.ResizeObserver) {
    const resizeObserver = new ResizeObserver(() => {
      if (!keyboard.hidden) {
        updateChatPosition();
      }
    });

    resizeObserver.observe(keyboard);
  }

  /* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */

  renderKeyboard();

  console.log('Hikari Glass Keyboard v5 initialized');
})();



