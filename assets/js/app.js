/* ============================================================
   ФизКульт — приложение тестов (vanilla JS, без зависимостей)
   ============================================================ */
(function () {
  "use strict";

  const TOPICS = window.QUIZ_TOPICS || [];
  const RAW = window.QUIZ_BANK || {};
  const STORE = "fizcult:v1:";
  const LETTERS = ["А", "Б", "В", "Г"];
  const app = document.getElementById("app");
  const modalRoot = document.getElementById("modal-root");
  const toastRoot = document.getElementById("toast-root");

  const GRADE_META = {
    5: {
      label: "Отлично",
      title: "Отличный результат!",
      text: "Материал усвоен уверенно. Можно переходить к следующей теме или повторить её для закрепления.",
      color: "#16a34a"
    },
    4: {
      label: "Хорошо",
      title: "Хороший результат!",
      text: "Основные понятия вы знаете. Просмотрите разбор ошибок — и результат станет ещё выше.",
      color: "#2563eb"
    },
    3: {
      label: "Удовлетворительно",
      title: "Есть над чем поработать",
      text: "База есть, но часть материала стоит повторить. Обратите внимание на пояснения к неверным ответам.",
      color: "#d97706"
    },
    2: {
      label: "Нужно повторить",
      title: "Материал стоит повторить",
      text: "Пока не всё получилось. Изучите разбор ответов и попробуйте пройти тест снова — прогресс обязательно будет.",
      color: "#dc2626"
    }
  };

  /* ---------------- Storage ---------------- */

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(STORE + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(STORE + key, JSON.stringify(value));
    } catch (err) {
      /* приватный режим — просто продолжаем без сохранения */
    }
  }

  function remove(key) {
    try {
      localStorage.removeItem(STORE + key);
    } catch (err) {
      /* ignore */
    }
  }

  /* ---------------- Utils ---------------- */

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function plural(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
    return many;
  }

  function formatTime(totalSeconds) {
    const sec = Math.max(0, Math.floor(totalSeconds || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function strHash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Правильный ответ детерминированно ставится на разную позицию,
  // чтобы варианты не запоминались по порядку.
  function buildQuestions(slug, rawQuestions) {
    return (rawQuestions || []).map(function (raw, index) {
      const rnd = makeRng(strHash(slug + ":" + index));
      const correct = Math.floor(rnd() * 4);
      const options = raw.d.slice(0, 3);
      options.splice(correct, 0, raw.a);
      return {
        q: raw.q,
        options: options,
        correct: correct,
        explanation: raw.e
      };
    });
  }

  const TESTS = TOPICS.map(function (topic, index) {
    return Object.assign({}, topic, {
      num: index + 1,
      questions: buildQuestions(topic.slug, RAW[topic.slug])
    });
  }).filter(function (test) {
    return test.questions.length > 0;
  });

  const TEST_BY_SLUG = {};
  TESTS.forEach(function (test) {
    TEST_BY_SLUG[test.slug] = test;
  });

  const TOTAL_QUESTIONS = TESTS.reduce(function (sum, test) {
    return sum + test.questions.length;
  }, 0);

  /* ---------------- Theme ---------------- */

  const THEME_KEY = STORE + "theme";
  const themeButton = document.getElementById("themeToggle");
  const metaTheme = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#0a0f1d" : "#f2f5fb");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (err) {
      /* ignore */
    }
  }

  (function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (err) {
      /* ignore */
    }
    const preferred = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(saved === "dark" || saved === "light" ? saved : preferred);
  })();

  if (themeButton) {
    themeButton.addEventListener("click", function () {
      applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });
  }

  /* ---------------- Modal / toast ---------------- */

  function showModal(options) {
    const opts = options || {};
    return new Promise(function (resolve) {
      let settled = false;

      function close(value) {
        if (settled) return;
        settled = true;
        modalRoot.innerHTML = "";
        document.removeEventListener("keydown", onKey);
        resolve(value);
      }

      function onKey(event) {
        if (event.key === "Escape") close(false);
      }

      modalRoot.innerHTML =
        '<div class="modal-backdrop" role="presentation">' +
          '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
            '<h2 id="modalTitle">' + esc(opts.title || "Подтверждение") + "</h2>" +
            "<p>" + esc(opts.body || "") + "</p>" +
            '<div class="modal__actions">' +
              '<button type="button" class="btn btn--ghost" data-cancel>' + esc(opts.cancelText || "Отмена") + "</button>" +
              '<button type="button" class="btn ' + (opts.tone === "success" ? "btn--success" : "btn--primary") + '" data-confirm>' + esc(opts.confirmText || "Подтвердить") + "</button>" +
            "</div>" +
          "</div>" +
        "</div>";

      const backdrop = modalRoot.querySelector(".modal-backdrop");
      const confirmBtn = modalRoot.querySelector("[data-confirm]");
      const cancelBtn = modalRoot.querySelector("[data-cancel]");

      backdrop.addEventListener("click", function (event) {
        if (event.target === backdrop) close(false);
      });
      confirmBtn.addEventListener("click", function () { close(true); });
      cancelBtn.addEventListener("click", function () { close(false); });
      document.addEventListener("keydown", onKey);
      confirmBtn.focus();
    });
  }

  function toast(message) {
    if (!toastRoot) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    toastRoot.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 2200);
  }

  /* ---------------- Session / result ---------------- */

  let session = null;
  let timerId = null;
  let homeQuery = "";
  let reviewFilter = "all";

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function persistSession() {
    if (!session) return;
    save("progress:" + session.slug, {
      answers: session.answers,
      current: session.current,
      elapsed: session.elapsed
    });
  }

  function answeredCount() {
    if (!session) return 0;
    return Object.keys(session.answers).filter(function (key) {
      const value = session.answers[key];
      return Number.isInteger(value) && value >= 0 && value < 4;
    }).length;
  }

  function createSession(test) {
    const saved = load("progress:" + test.slug, null);
    const answers = {};
    if (saved && saved.answers && typeof saved.answers === "object") {
      Object.keys(saved.answers).forEach(function (key) {
        const index = Number(key);
        const value = saved.answers[key];
        if (Number.isInteger(index) && index >= 0 && index < test.questions.length &&
            Number.isInteger(value) && value >= 0 && value < 4) {
          answers[index] = value;
        }
      });
    }
    return {
      test: test,
      slug: test.slug,
      answers: answers,
      current: clamp(Number(saved && saved.current) || 0, 0, test.questions.length - 1),
      elapsed: Math.max(0, Number(saved && saved.elapsed) || 0)
    };
  }

  function gradeFor(percent) {
    if (percent >= 90) return 5;
    if (percent >= 75) return 4;
    if (percent >= 60) return 3;
    return 2;
  }

  function finishTest() {
    if (!session) return;
    const test = session.test;
    const total = test.questions.length;
    const answers = session.answers;
    let correct = 0;
    let unanswered = 0;

    test.questions.forEach(function (question, index) {
      if (Number.isInteger(answers[index])) {
        if (answers[index] === question.correct) correct++;
      } else {
        unanswered++;
      }
    });

    const percent = Math.round((correct / total) * 100);
    const grade = gradeFor(percent);
    const result = {
      slug: test.slug,
      correct: correct,
      total: total,
      percent: percent,
      grade: grade,
      unanswered: unanswered,
      elapsed: session.elapsed,
      finishedAt: Date.now(),
      answers: Object.assign({}, answers)
    };

    save("result:" + test.slug, result);

    const previousBest = load("best:" + test.slug, null);
    if (!previousBest || percent > previousBest.percent ||
        (percent === previousBest.percent && result.elapsed < (previousBest.elapsed || Infinity))) {
      save("best:" + test.slug, {
        percent: percent,
        grade: grade,
        correct: correct,
        total: total,
        elapsed: result.elapsed,
        date: result.finishedAt
      });
    }

    remove("progress:" + test.slug);
    stopTimer();
    session = null;
    window.location.hash = "#/result/" + test.slug;
  }

  async function requestFinish() {
    if (!session) return;
    const total = session.test.questions.length;
    const answered = answeredCount();
    if (answered < total) {
      const ok = await showModal({
        title: "Завершить тест?",
        body: "Вы ответили на " + answered + " из " + total + ". Неотвеченные вопросы будут засчитаны как ошибки.",
        confirmText: "Завершить",
        cancelText: "Вернуться",
        tone: "success"
      });
      if (!ok) return;
    }
    finishTest();
  }

  /* ---------------- Home ---------------- */

  function topicCard(test) {
    const best = load("best:" + test.slug, null);
    const progress = load("progress:" + test.slug, null);
    const progressAnswered = progress && progress.answers ? Object.keys(progress.answers).length : 0;
    const minutes = Math.max(8, Math.round(test.questions.length * 0.4));

    let footer;
    if (best) {
      footer = '<span class="best">★ Лучший: ' + best.percent + "% · оценка " + best.grade + "</span>";
    } else if (progressAnswered > 0) {
      footer = '<span class="progress">Продолжить · ' + progressAnswered + "/" + test.questions.length + "</span>";
    } else {
      footer = "<span>Начать тест</span>";
    }

    return (
      '<a class="topic-card" href="#/test/' + encodeURIComponent(test.slug) + '" style="--c:' + esc(test.color) + '">' +
        '<div class="topic-card__top">' +
          '<span class="topic-icon" aria-hidden="true">' + esc(test.icon) + "</span>" +
          '<span class="topic-index">' + String(test.num).padStart(2, "0") + "</span>" +
        "</div>" +
        "<h3>" + esc(test.title) + "</h3>" +
        "<p>" + esc(test.description) + "</p>" +
        '<div class="topic-card__meta">' +
          "<span>" + test.questions.length + " " + plural(test.questions.length, "вопрос", "вопроса", "вопросов") + "</span>" +
          "<span>~" + minutes + " мин</span>" +
          (test.merged ? "<span>2 темы</span>" : "") +
        "</div>" +
        '<div class="topic-card__footer">' + footer +
          '<span class="arrow" aria-hidden="true">→</span>' +
        "</div>" +
      "</a>"
    );
  }

  function topicGridHtml(query) {
    const q = String(query || "").trim().toLowerCase();
    const filtered = TESTS.filter(function (test) {
      if (!q) return true;
      return (test.title + " " + test.description).toLowerCase().indexOf(q) !== -1;
    });

    if (!filtered.length) {
      return '<div class="empty-state"><strong>Ничего не найдено</strong>Попробуйте другое слово — например, «лыжи», «баскетбол» или «ЗОЖ».</div>';
    }
    return filtered.map(topicCard).join("");
  }

  function updateHomeGrid() {
    const grid = document.getElementById("topicGrid");
    const count = document.getElementById("foundCount");
    if (!grid) return;
    grid.innerHTML = topicGridHtml(homeQuery);
    if (count) {
      const q = homeQuery.trim();
      const n = q ? TESTS.filter(function (t) {
        return (t.title + " " + t.description).toLowerCase().indexOf(q.toLowerCase()) !== -1;
      }).length : TESTS.length;
      count.textContent = q ? "Найдено: " + n : "Все темы: " + TESTS.length;
    }
  }

  function renderHome() {
    stopTimer();
    session = null;

    const bests = TESTS.map(function (test) { return load("best:" + test.slug, null); }).filter(Boolean);
    const completed = bests.length;
    const average = completed ? Math.round(bests.reduce(function (sum, item) { return sum + item.percent; }, 0) / completed) : 0;

    app.innerHTML =
      '<section class="hero">' +
        '<div class="hero__content">' +
          '<span class="eyebrow">Физическая культура · самопроверка</span>' +
          '<h1>Тесты, которые <span class="grad">прокачивают</span> знания</h1>' +
          '<p class="hero__lead">' +
            "13 тем для докладов и подготовки к занятиям: от физических качеств и лёгкой атлетики до ЗОЖ и адаптивной физкультуры. " +
            "Отвечайте в удобном темпе, а в конце получите разбор всех вопросов и оценку." +
          "</p>" +
          '<div class="hero__actions">' +
            '<a class="btn btn--primary btn--lg" href="#tests">Выбрать тест <span aria-hidden="true">→</span></a>' +
            '<a class="btn btn--ghost btn--lg" href="#about">Как это работает</a>' +
          "</div>" +
          '<div class="hero__stats">' +
            '<div class="hero__stat"><strong>' + TESTS.length + "</strong><span>тем для подготовки</span></div>" +
            '<div class="hero__stat"><strong>' + TOTAL_QUESTIONS + "</strong><span>вопросов с пояснениями</span></div>" +
            '<div class="hero__stat"><strong>' + completed + "/" + TESTS.length + "</strong><span>тестов пройдено</span></div>" +
          "</div>" +
        "</div>" +
        '<div class="hero__visual" aria-hidden="true">' +
          '<div class="orbit orbit--1">🏀</div>' +
          '<div class="orbit orbit--2">⛷️</div>' +
          '<div class="hero-ring" style="--p:' + average + '">' +
            '<div class="hero-ring__inner"><strong>' + (completed ? average + "%" : "—") + "</strong><span>" +
              (completed ? "средний лучший результат" : "пройдите первый тест") +
            "</span></div>" +
          "</div>" +
          '<div class="float-card float-card--a"><span>✓</span> Без регистрации</div>' +
          '<div class="float-card float-card--b"><span>★</span> Разбор ответов</div>' +
        "</div>" +
      "</section>" +

      '<section id="tests">' +
        '<div class="section-head">' +
          "<div><span class=\"eyebrow\">Каталог</span><h2>Выберите тему</h2>" +
            '<p id="foundCount">Все темы: ' + TESTS.length + "</p></div>" +
          '<label class="search">' +
            '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
            '<input type="search" id="searchInput" placeholder="Поиск по темам…" aria-label="Поиск по темам" value="' + esc(homeQuery) + '">' +
          "</label>" +
        "</div>" +
        '<div class="topic-grid" id="topicGrid">' + topicGridHtml(homeQuery) + "</div>" +
      "</section>" +

      '<section class="about" id="about">' +
        '<div class="about-card"><div class="about-card__num">1</div><h3>Выберите тему</h3>' +
          "<p>Каждый тест открывается по отдельной ссылке. Можно проходить темы в любом порядке.</p></div>" +
        '<div class="about-card"><div class="about-card__num">2</div><h3>Отвечайте спокойно</h3>' +
          "<p>Вопросы идут по одному, ответы сохраняются автоматически. Вернуться к пропущенному можно через навигацию.</p></div>" +
        '<div class="about-card"><div class="about-card__num">3</div><h3>Получите разбор</h3>' +
          "<p>Кнопка «Завершить тест» покажет все вопросы, ваши ответы, правильные варианты, пояснения и итоговую оценку.</p></div>" +
      "</section>";

    const searchInput = document.getElementById("searchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function (event) {
        homeQuery = event.target.value;
        updateHomeGrid();
      });
    }
  }

  /* ---------------- Test page ---------------- */

  function renderQuestion() {
    const test = session.test;
    const total = test.questions.length;
    const index = session.current;
    const question = test.questions[index];
    const selected = session.answers[index];
    const area = document.getElementById("questionArea");
    if (!area) return;

    const optionsHtml = question.options.map(function (option, i) {
      const isSelected = selected === i;
      return (
        '<button type="button" class="option' + (isSelected ? " is-selected" : "") + '" data-opt="' + i + '" ' +
          'role="radio" aria-checked="' + (isSelected ? "true" : "false") + '">' +
          '<span class="option__key" aria-hidden="true">' + LETTERS[i] + "</span>" +
          '<span class="option__text">' + esc(option) + "</span>" +
          '<span class="option__mark" aria-hidden="true">' + (isSelected ? "✓" : "") + "</span>" +
        "</button>"
      );
    }).join("");

    area.innerHTML =
      '<div class="question-card">' +
        '<div class="question-card__meta">' +
          '<span class="pill">Вопрос ' + (index + 1) + " из " + total + "</span>" +
          (selected != null
            ? '<span class="pill pill--ok">Ответ выбран</span>'
            : '<span class="pill pill--muted">Нет ответа</span>') +
        "</div>" +
        '<h2 class="question-text">' + esc(question.q) + "</h2>" +
        '<div class="options" role="radiogroup" aria-label="Варианты ответа">' + optionsHtml + "</div>" +
        '<p class="kbd-hint">Клавиши <kbd>1</kbd>–<kbd>4</kbd> — выбрать ответ, <kbd>←</kbd> <kbd>→</kbd> — переключить вопрос.</p>' +
      "</div>";

    area.querySelectorAll("[data-opt]").forEach(function (button) {
      button.addEventListener("click", function () {
        selectOption(Number(button.getAttribute("data-opt")));
      });
    });

    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");
    const counter = document.getElementById("navCounter");
    if (prevBtn) prevBtn.disabled = index === 0;
    if (nextBtn) {
      nextBtn.innerHTML = index === total - 1
        ? 'Завершить тест <span aria-hidden="true">✓</span>'
        : 'Далее <span aria-hidden="true">→</span>';
    }
    if (counter) counter.textContent = (index + 1) + " / " + total;
  }

  function renderPalette() {
    const palette = document.getElementById("palette");
    if (!palette) return;
    const total = session.test.questions.length;
    let html = "";
    for (let i = 0; i < total; i++) {
      const classes = ["palette__btn"];
      if (Number.isInteger(session.answers[i])) classes.push("is-answered");
      if (i === session.current) classes.push("is-current");
      html += '<button type="button" class="' + classes.join(" ") + '" data-jump="' + i + '" ' +
        'aria-label="Вопрос ' + (i + 1) + (Number.isInteger(session.answers[i]) ? ", ответ выбран" : "") + '" ' +
        'aria-current="' + (i === session.current ? "true" : "false") + '">' + (i + 1) + "</button>";
    }
    palette.innerHTML = html;
    palette.querySelectorAll("[data-jump]").forEach(function (button) {
      button.addEventListener("click", function () {
        goTo(Number(button.getAttribute("data-jump")));
      });
    });
  }

  function updateProgressUI() {
    const total = session.test.questions.length;
    const answered = answeredCount();
    const percent = Math.round((answered / total) * 100);
    const fill = document.getElementById("progressFill");
    const text = document.getElementById("progressText");
    const percentText = document.getElementById("progressPercent");
    if (fill) fill.style.width = percent + "%";
    if (text) text.textContent = "Отвечено " + answered + " из " + total;
    if (percentText) percentText.textContent = percent + "%";
  }

  function selectOption(optionIndex) {
    if (!session) return;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= 4) return;
    session.answers[session.current] = optionIndex;
    persistSession();
    renderQuestion();
    renderPalette();
    updateProgressUI();
  }

  function goTo(index) {
    if (!session) return;
    session.current = clamp(index, 0, session.test.questions.length - 1);
    persistSession();
    renderQuestion();
    renderPalette();
    if (window.innerWidth <= 1000) {
      const area = document.getElementById("questionArea");
      if (area) area.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function startTimer() {
    const timerValue = document.getElementById("timerValue");
    function paint() {
      if (timerValue) timerValue.textContent = formatTime(session.elapsed);
    }
    paint();
    stopTimer();
    timerId = setInterval(function () {
      if (!session) return;
      session.elapsed++;
      paint();
      if (session.elapsed % 5 === 0) persistSession();
    }, 1000);
  }

  function copyCurrentLink() {
    const url = window.location.href;
    function done() { toast("Ссылка на тест скопирована"); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(fallback);
    } else {
      fallback();
    }
    function fallback() {
      const input = document.createElement("textarea");
      input.value = url;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      try { document.execCommand("copy"); done(); } catch (err) { toast("Не удалось скопировать ссылку"); }
      input.remove();
    }
  }

  function renderTest(slug) {
    const test = TEST_BY_SLUG[slug];
    if (!test) {
      renderNotFound();
      return;
    }

    session = createSession(test);
    const total = test.questions.length;

    app.innerHTML =
      '<div class="test-page">' +
        '<a class="back-link" href="#/">← Все тесты</a>' +
        '<div class="test-head">' +
          '<div class="test-head__row">' +
            "<div>" +
              '<span class="eyebrow">Тест · ' + total + " " + plural(total, "вопрос", "вопроса", "вопросов") + "</span>" +
              "<h1>" + esc(test.title) + "</h1>" +
            "</div>" +
            '<div class="test-head__tools">' +
              '<span class="timer" title="Время прохождения">' +
                '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 9v4.5l3 1.8M9.5 2.5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
                '<span id="timerValue">00:00</span>' +
              "</span>" +
              '<button type="button" class="btn btn--ghost btn--sm" id="copyBtn">Ссылка</button>' +
            "</div>" +
          "</div>" +
          '<div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>' +
          '<div class="progress-meta"><span id="progressText"></span><span id="progressPercent"></span></div>' +
        "</div>" +
        '<div class="test-layout">' +
          "<div>" +
            '<div id="questionArea"></div>' +
            '<div class="test-nav">' +
              '<button type="button" class="btn btn--ghost" id="prevBtn">← Назад</button>' +
              '<span class="test-nav__counter" id="navCounter"></span>' +
              '<button type="button" class="btn btn--primary" id="nextBtn">Далее →</button>' +
            "</div>" +
            '<button type="button" class="btn btn--success mobile-finish" id="finishBtnMobile">Завершить тест</button>' +
          "</div>" +
          '<aside class="test-side">' +
            '<div class="side-card">' +
              "<h3>Навигация по вопросам</h3>" +
              '<div class="palette" id="palette"></div>' +
              '<div class="legend">' +
                '<span><i></i> без ответа</span>' +
                '<span><i class="answered"></i> есть ответ</span>' +
                '<span><i class="current"></i> текущий</span>' +
              "</div>" +
            "</div>" +
            '<div class="side-card finish-card">' +
              '<button type="button" class="btn btn--success" id="finishBtn">Завершить тест</button>' +
              "<p>Покажем все ответы, правильные варианты, пояснения и оценку.</p>" +
            "</div>" +
            '<button type="button" class="reset-link" id="resetBtn">Сбросить ответы</button>' +
          "</aside>" +
        "</div>" +
      "</div>";

    renderQuestion();
    renderPalette();
    updateProgressUI();
    startTimer();

    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");
    const finishBtn = document.getElementById("finishBtn");
    const finishBtnMobile = document.getElementById("finishBtnMobile");
    const resetBtn = document.getElementById("resetBtn");
    const copyBtn = document.getElementById("copyBtn");

    if (prevBtn) prevBtn.addEventListener("click", function () { goTo(session.current - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () {
      if (session.current === session.test.questions.length - 1) {
        requestFinish();
      } else {
        goTo(session.current + 1);
      }
    });
    if (finishBtn) finishBtn.addEventListener("click", requestFinish);
    if (finishBtnMobile) finishBtnMobile.addEventListener("click", requestFinish);
    if (copyBtn) copyBtn.addEventListener("click", copyCurrentLink);
    if (resetBtn) {
      resetBtn.addEventListener("click", async function () {
        const ok = await showModal({
          title: "Сбросить ответы?",
          body: "Все выбранные ответы и таймер будут обнулены. Это действие нельзя отменить.",
          confirmText: "Сбросить",
          cancelText: "Отмена"
        });
        if (!ok) return;
        remove("progress:" + test.slug);
        session = createSession(test);
        renderQuestion();
        renderPalette();
        updateProgressUI();
        startTimer();
        toast("Ответы сброшены");
      });
    }
  }

  /* ---------------- Result page ---------------- */

  function reviewOptionsHtml(question, userAnswer) {
    return question.options.map(function (option, i) {
      let classes = "review-option";
      let tag = "";
      if (i === question.correct) {
        classes += " is-correct";
        tag = userAnswer === i ? "Ваш ответ · верно" : "Правильный ответ";
      } else if (userAnswer === i) {
        classes += " is-wrong";
        tag = "Ваш ответ";
      }
      return (
        '<div class="' + classes + '">' +
          '<span class="review-option__key" aria-hidden="true">' + LETTERS[i] + "</span>" +
          "<span>" + esc(option) + "</span>" +
          (tag ? '<span class="review-tag">' + tag + "</span>" : "") +
        "</div>"
      );
    }).join("");
  }

  function reviewListHtml(test, result) {
    let indexes = test.questions.map(function (_, i) { return i; });
    if (reviewFilter === "wrong") {
      indexes = indexes.filter(function (i) {
        return result.answers[i] !== test.questions[i].correct;
      });
    }

    if (!indexes.length) {
      return '<div class="review-empty">Ошибок нет — все вопросы отвечены верно. Отличная работа!</div>';
    }

    return indexes.map(function (index) {
      const question = test.questions[index];
      const userAnswer = result.answers[index];
      const isCorrect = userAnswer === question.correct;
      return (
        '<article class="review-item ' + (isCorrect ? "is-correct" : "is-wrong") + '">' +
          '<div class="review-item__head">' +
            '<span class="review-status" aria-hidden="true">' + (isCorrect ? "✓" : "✕") + "</span>" +
            "<h3><span class=\"review-num\">" + (index + 1) + ".</span>" + esc(question.q) +
              (!Number.isInteger(userAnswer) ? ' <span class="pill pill--warn">Без ответа</span>' : "") +
            "</h3>" +
          "</div>" +
          '<div class="review-options">' + reviewOptionsHtml(question, userAnswer) + "</div>" +
          '<div class="review-explanation"><strong>Пояснение.</strong> ' + esc(question.explanation) + "</div>" +
        "</article>"
      );
    }).join("");
  }

  function renderResult(slug) {
    stopTimer();
    session = null;
    reviewFilter = "all";

    const test = TEST_BY_SLUG[slug];
    if (!test) {
      renderNotFound();
      return;
    }
    const result = load("result:" + slug, null);
    if (!result) {
      window.location.hash = "#/test/" + slug;
      return;
    }

    const meta = GRADE_META[result.grade] || GRADE_META[2];
    const wrong = result.total - result.correct;
    const unanswered = result.unanswered || 0;

    app.innerHTML =
      '<div class="result-page">' +
        '<a class="back-link" href="#/">← Все тесты</a>' +
        '<section class="result-hero">' +
          '<div class="result-ring" style="--p:' + result.percent + ";--ring:" + meta.color + '">' +
            '<div class="result-ring__inner"><strong>' + result.percent + "%</strong><span>правильных ответов</span></div>" +
          "</div>" +
          '<div class="result-info">' +
            '<span class="grade-badge grade-badge--' + result.grade + '">Оценка ' + result.grade + " · " + meta.label + "</span>" +
            "<h1>" + meta.title + "</h1>" +
            "<p>" + meta.text + " Тема: «" + esc(test.title) + "».</p>" +
            '<div class="result-stats">' +
              '<div class="stat-chip stat-chip--ok"><strong>' + result.correct + "</strong><span>верно</span></div>" +
              '<div class="stat-chip stat-chip--bad"><strong>' + wrong + "</strong><span>ошибок</span></div>" +
              '<div class="stat-chip"><strong>' + unanswered + "</strong><span>без ответа</span></div>" +
              '<div class="stat-chip"><strong>' + formatTime(result.elapsed) + "</strong><span>время</span></div>" +
            "</div>" +
            '<div class="result-actions">' +
              '<button type="button" class="btn btn--primary" id="restartBtn">Пройти заново</button>' +
              '<a class="btn btn--ghost" href="#/">К списку тестов</a>' +
              '<button type="button" class="btn btn--ghost" id="printBtn">Печать / PDF</button>' +
            "</div>" +
          "</div>" +
        "</section>" +
        '<section class="review-section">' +
          '<div class="review-head">' +
            "<h2>Разбор ответов <small>" + result.total + " " + plural(result.total, "вопрос", "вопроса", "вопросов") + "</small></h2>" +
            '<div class="filters" role="group" aria-label="Фильтр разбора">' +
              '<button type="button" class="filter-btn is-active" data-filter="all">Все</button>' +
              '<button type="button" class="filter-btn" data-filter="wrong">Только ошибки (' + wrong + ")</button>" +
            "</div>" +
          "</div>" +
          '<div class="review-list" id="reviewList">' + reviewListHtml(test, result) + "</div>" +
        "</section>" +
      "</div>";

    const restartBtn = document.getElementById("restartBtn");
    const printBtn = document.getElementById("printBtn");
    const reviewList = document.getElementById("reviewList");

    if (restartBtn) {
      restartBtn.addEventListener("click", function () {
        remove("progress:" + slug);
        remove("result:" + slug);
        window.location.hash = "#/test/" + slug;
      });
    }
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });

    document.querySelectorAll("[data-filter]").forEach(function (button) {
      button.addEventListener("click", function () {
        reviewFilter = button.getAttribute("data-filter");
        document.querySelectorAll("[data-filter]").forEach(function (item) {
          item.classList.toggle("is-active", item === button);
        });
        if (reviewList) reviewList.innerHTML = reviewListHtml(test, result);
      });
    });
  }

  /* ---------------- 404 / router ---------------- */

  function renderNotFound() {
    session = null;
    app.innerHTML =
      '<div class="not-found">' +
        "<h1>Тест не найден</h1>" +
        "<p>Возможно, ссылка устарела или в адресе опечатка.</p>" +
        '<a class="btn btn--primary" href="#/">К списку тестов</a>' +
      "</div>";
  }

  function parseHash() {
    return window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  }

  function router() {
    if (session) persistSession();
    stopTimer();

    const parts = parseHash();
    let scrollTarget = null;

    if (parts[0] === "test" && parts[1]) {
      renderTest(decodeURIComponent(parts[1]));
    } else if (parts[0] === "result" && parts[1]) {
      renderResult(decodeURIComponent(parts[1]));
    } else {
      renderHome();
      if (parts[0] === "tests" || parts[0] === "about") scrollTarget = parts[0];
    }

    if (scrollTarget) {
      window.setTimeout(function () {
        const target = document.getElementById(scrollTarget);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  /* ---------------- Keyboard ---------------- */

  document.addEventListener("keydown", function (event) {
    if (document.querySelector(".modal-backdrop")) return;
    if (!session) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    if (/^[1-4]$/.test(event.key)) {
      event.preventDefault();
      selectOption(Number(event.key) - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (session.current < session.test.questions.length - 1) goTo(session.current + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (session.current > 0) goTo(session.current - 1);
    }
  });

  window.addEventListener("beforeunload", function () {
    if (session) persistSession();
  });

  window.addEventListener("hashchange", router);
  router();
})();
