#!/usr/bin/env node
/**
 * Проверка банка вопросов: запуск — node scripts/validate.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const dataDir = path.join(root, "assets", "js", "data");
const context = { window: {} };
vm.createContext(context);

const files = fs.readdirSync(dataDir).filter((file) => file.endsWith(".js"));
files.forEach((file) => {
  const code = fs.readFileSync(path.join(dataDir, file), "utf8");
  vm.runInContext(code, context, { filename: file });
});

const topics = context.window.QUIZ_TOPICS || [];
const bank = context.window.QUIZ_BANK || {};
const problems = [];
const seenTitles = new Map();
let total = 0;

if (!topics.length) problems.push("Не найден список тем QUIZ_TOPICS");

topics.forEach((topic) => {
  const questions = bank[topic.slug];
  if (!Array.isArray(questions)) {
    problems.push(`${topic.slug}: нет массива вопросов`);
    return;
  }
  total += questions.length;
  if (questions.length < 35 || questions.length > 40) {
    problems.push(`${topic.slug}: ${questions.length} вопросов (нужно 35–40)`);
  }
  if (!topic.title || !topic.description || !topic.icon || !topic.color) {
    problems.push(`${topic.slug}: не заполнены метаданные темы`);
  }
  if (seenTitles.has(topic.title)) {
    problems.push(`Дублируется название темы: ${topic.title}`);
  }
  seenTitles.set(topic.title, true);

  const seenQuestions = new Set();
  questions.forEach((item, index) => {
    const label = `${topic.slug}[${index + 1}]`;
    ["q", "a", "e"].forEach((field) => {
      if (typeof item[field] !== "string" || !item[field].trim()) {
        problems.push(`${label}: пустое поле ${field}`);
      }
    });
    if (!Array.isArray(item.d) || item.d.length !== 3) {
      problems.push(`${label}: должно быть ровно 3 дистрактора`);
      return;
    }
    const options = [item.a, ...item.d];
    if (options.some((option) => typeof option !== "string" || !option.trim())) {
      problems.push(`${label}: пустой вариант ответа`);
    }
    if (new Set(options.map((option) => option.trim().toLowerCase())).size !== 4) {
      problems.push(`${label}: повторяющиеся варианты ответа`);
    }
    if (seenQuestions.has(item.q)) {
      problems.push(`${label}: повторяющийся вопрос`);
    }
    seenQuestions.add(item.q);
  });
});

Object.keys(bank).forEach((slug) => {
  if (!topics.some((topic) => topic.slug === slug)) {
    problems.push(`${slug}: банк есть, но темы нет в списке`);
  }
});

if (problems.length) {
  console.error("Найдены проблемы:\n" + problems.map((item) => " - " + item).join("\n"));
  process.exit(1);
}

console.log(`OK: ${topics.length} тем, ${total} вопросов.`);
topics.forEach((topic) => {
  console.log(` - ${topic.title}: ${bank[topic.slug].length}`);
});
