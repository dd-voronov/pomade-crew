// Made-up messages to the First Mate of a made-up workspace, with where each part of them belongs. The prompt of
// `src/backend/firstMate/routerTexts.ts` is measured on them by hand (`measure.ts`). Those with `unseen` are read only
// once a prompt is final: looking at them while changing it would make the measure worthless.

import type { Knowledge } from "../../src/backend/firstMate/knows.ts";
import type { MateDocument } from "../../src/firstMate/api.ts";

export type Kind = "clear" | "unclear" | "several" | "looks-wrong" | "about-a-group" | "no-group" | "no-request" | "follow-up" | "idea";
/**
 * Where the part of the message that holds `of` belongs: `to` a group; `ask` when only the Owner can say, with those it is
 * likely for, and `says` what the question to them has to name; `me` when no group is to have it: "talk" begins a conversation, also as a
 * wish to have `changes` made, "greeting" does not.
 */
export type Part = { of: string } & ({ to: string } | { ask: readonly string[]; says?: string } | { me: "greeting" | "talk"; changes?: readonly MateDocument[] });
export type Sample = {
  id: string;
  kind: Kind;
  text: string;
  parts: readonly Part[];
  /** The requests before it, a line each. */
  latest?: readonly string[];
  /** What stands behind the numbers in it. */
  mentioned?: string;
  /** `id` is what an answer names. */
  questions?: readonly { id: string; words: string; likely: readonly string[]; why: string }[];
  /** The question that is answered, and the group it names. */
  answers?: { question: string; to: string };
  unseen?: true;
};

export const WORKSPACE: Knowledge = {
  owner: "Nora runs a small bakery with her brother Tim, teaches photography on Saturdays, and builds a quiz app in the evenings. She writes in English and Russian.",
  workspace: "Projects holds all projects, Archive what is over, Knowledge the notes Nora keeps for good.",
  folders: ["Agents", "Apps", "Archive", "Knowledge", "Projects"],
  groups: [
    {
      id: "bakery",
      name: "Harbour Bakery",
      about: "The bakery: what is baked, sold and ordered.",
      projects: [
        { name: "Till", about: "The program at the counter: prices, receipts, the day's total." },
        { name: "Web shop", about: "Customers order bread and cakes online: basket, payment, pick-up times." },
        { name: "Recipes" },
      ],
      open: [
        { is: "card", title: "Which pick-up times on Sundays?" },
        { is: "task", key: "SHOP-14", title: "The basket forgets its content" },
      ],
    },
    {
      id: "quiz",
      name: "QuizLab",
      about: "The quiz app for phones and its questions.",
      projects: [{ name: "QuizLab app" }, { name: "Question bank", about: "All questions with their answers and pictures." }],
      open: [{ is: "task", key: "QUIZ-31", title: "A timer for each round" }],
    },
    {
      id: "money",
      name: "Money",
      about: "Paying people and bills, for the bakery and at home.",
      projects: [
        { name: "Invoices", about: "Bills we send and bills we get." },
        { name: "Payroll", about: "The wages of the bakery's staff." },
        { name: "Taxes" },
      ],
      open: [{ is: "task", key: "PAY-8", title: "Wages for the holidays" }],
    },
    {
      id: "home",
      name: "Home",
      about: "The house, the garden and the family calendar.",
      projects: [{ name: "Kitchen renovation" }, { name: "Garden" }, { name: "Family calendar" }],
      open: [{ is: "card", title: "Three offers for the kitchen floor" }],
    },
    {
      id: "writing",
      name: "Writing",
      about: "Texts for readers.",
      projects: [{ name: "Blog", about: "Nora's blog about bread and light." }, { name: "Newsletter", about: "The bakery's monthly letter to customers." }],
      open: [{ is: "task", key: "BLOG-5", title: "Post about sourdough in winter" }],
    },
    {
      id: "course",
      name: "Photo Course",
      about: "The Saturday course in photography.",
      projects: [{ name: "Lessons", about: "Slides and exercises." }, { name: "Student site", about: "Where students sign up, pay and hand in pictures." }],
      open: [{ is: "task", key: "FOTO-12", title: "Students can hand in ten pictures at once" }],
    },
    {
      id: "tools",
      name: "Tools",
      about: "Small programs for Nora's own Mac.",
      projects: [{ name: "Snapper", about: "Takes screenshots and names them." }, { name: "Night backup", about: "Copies all projects to the disk in the cellar." }],
      open: [],
    },
  ],
  ungrouped: ["Workspace", "Boat"],
};

const SENT = 'R-7 "The names in the question bank are sorted wrongly": QuizLab';
const R3 = `> R-3, a request of 2026-05-02: the group has it.
> It went to Writing, which sent it back: The shop is the bakery's.
> It went to Harbour Bakery.
> Task SHOP-11 "Round prices": done. All prices end in full cents.
> The captain's words: Round all prices in the web shop to full cents`;
const COLOURS = { id: "colours", words: "Make the buttons bigger, my mother can't hit them", likely: ["bakery", "quiz", "course"], why: "Three groups have an app or a site with buttons." };
const SIGN_UP = { id: "sign-up", words: "Нужна форма для записи", likely: ["course", "writing"], why: "Записаться можно и на курс, и на рассылку." };

const SAMPLES: readonly Sample[] = [
  // One group, plainly.
  { id: "c1", kind: "clear", text: "The basket forgets what is in it when I close the tab.", parts: [{ of: "basket", to: "bakery" }] },
  { id: "c2", kind: "clear", text: "Add a sound when the round's timer runs out", parts: [{ of: "sound", to: "quiz" }] },
  { id: "c3", kind: "clear", unseen: true, text: "Snapper should put the date first in the file name.", parts: [{ of: "Snapper", to: "tools" }] },
  { id: "c4", kind: "clear", text: "Wages go out two days earlier this month because of the holidays.", parts: [{ of: "Wages", to: "money" }] },
  { id: "c5", kind: "clear", text: "Compare the three floor offers for the kitchen once more, the oak one seems too cheap. What is not in the price?", parts: [{ of: "oak", to: "home" }, { of: "not in the price", to: "home" }] },
  { id: "c6", kind: "clear", unseen: true, text: "Students complain that they can't sign up from a phone: the button is under the keyboard.", parts: [{ of: "sign up", to: "course" }] },
  { id: "c7", kind: "clear", text: "Перенеси пост про закваску на пятницу и поменяй первую картинку", parts: [{ of: "закваску", to: "writing" }, { of: "картинку", to: "writing" }] },
  { id: "c8", kind: "clear", text: "Касса печатает чек без даты", parts: [{ of: "чек", to: "bakery" }] },
  { id: "c9", kind: "clear", unseen: true, text: "Ночная копия вчера не сделалась, посмотри почему.", parts: [{ of: "копия", to: "tools" }] },
  { id: "c10", kind: "clear", text: "FOTO-12: ten is too few, make it twenty", parts: [{ of: "twenty", to: "course" }] },
  { id: "c11", kind: "clear", text: "Проверь, все ли вопросы про столицы имеют картинку. Если нет, найди их и составь список.", parts: [{ of: "столицы", to: "quiz" }, { of: "список", to: "quiz" }] },
  { id: "c12", kind: "clear", unseen: true, text: "Напиши Тиму письмо про налог за третий квартал: сколько платим и до какого числа", parts: [{ of: "налог", to: "money" }] },
  {
    id: "c13",
    kind: "clear",
    text: "The web shop answers with this when I pay:\n```\nError: amount must be a whole number\n  at pay (checkout.ts:41)\n```\nIt began this morning. I think it is the new discount, but I'm not sure.",
    parts: [{ of: "checkout.ts", to: "bakery" }, { of: "discount", to: "bakery" }],
  },
  { id: "c14", kind: "clear", text: "Tomatoes: which week do we plant them out, and where did they stand last year?", parts: [{ of: "Tomatoes", to: "home" }] },

  // Only the captain can say.
  { id: "u1", kind: "unclear", text: "Make the form shorter, nobody fills it in", parts: [{ of: "form", ask: ["course", "bakery"] }] },
  { id: "u2", kind: "unclear", text: "It is slow again.", parts: [{ of: "slow", ask: [] }] },
  { id: "u3", kind: "unclear", unseen: true, text: "Change the logo on the site to the new one", parts: [{ of: "logo", ask: ["bakery", "course", "writing"] }] },
  { id: "u4", kind: "unclear", text: "Can we finish this before Friday?", parts: [{ of: "Friday", ask: [] }] },
  { id: "u5", kind: "unclear", text: "Поправь опечатку на главной странице", parts: [{ of: "опечатку", ask: ["bakery", "course", "writing"] }] },
  { id: "u6", kind: "unclear", unseen: true, text: "Сделай как договорились", parts: [{ of: "договорились", ask: [] }] },
  { id: "u7", kind: "unclear", text: "The payment page shows the wrong currency.", parts: [{ of: "currency", ask: ["bakery", "course"] }] },
  { id: "u8", kind: "unclear", text: "Paint the hull before the season starts and find a cheaper mooring.", parts: [{ of: "hull", ask: [] }] },
  { id: "u9", kind: "unclear", unseen: true, text: "The boat's insurance runs out in March, get two offers.", parts: [{ of: "insurance", ask: ["money", "home"] }] },
  { id: "u10", kind: "unclear", text: "Сделай картинки поменьше, грузится долго", parts: [{ of: "картинки", ask: ["bakery", "course", "writing", "quiz"] }] },

  // Several requests in one message.
  { id: "s1", kind: "several", text: "The basket forgets its content when I close the tab. Wages should be ready two days earlier. And add a sound to the quiz when time is up.", parts: [{ of: "basket", to: "bakery" }, { of: "Wages", to: "money" }, { of: "sound", to: "quiz" }] },
  { id: "s2", kind: "several", text: "Post the sourdough text on Friday, and tell the backup to keep thirty days instead of ten", parts: [{ of: "sourdough", to: "writing" }, { of: "thirty days", to: "tools" }] },
  { id: "s3", kind: "several", unseen: true, text: "Two things: the till shows yesterday's total in the morning, and the slides for lesson 4 are missing the part on shutter speed.", parts: [{ of: "till", to: "bakery" }, { of: "shutter", to: "course" }] },
  { id: "s4", kind: "several", text: "Закажи краску для кухни. Счёт за муку оплачен дважды, разберись. И ещё: в приложении с вопросами нет кнопки «назад».", parts: [{ of: "краску", to: "home" }, { of: "муку", to: "money" }, { of: "назад", to: "quiz" }] },
  { id: "s5", kind: "several", text: "Snapper crashes when the disk is full, and make the buttons on the site round", parts: [{ of: "Snapper", to: "tools" }, { of: "buttons", ask: ["bakery", "course"] }] },
  { id: "s6", kind: "several", unseen: true, text: "В блоге не открывается архив. Расписание для семьи: Лео в среду к врачу в 15:30. Рецепт ржаного поменяй на 70% гидратации.", parts: [{ of: "архив", to: "writing" }, { of: "врачу", to: "home" }, { of: "ржаного", to: "bakery" }] },
  { id: "s7", kind: "several", text: "All of this before Friday: new prices in the till, wages for December, the newsletter.", parts: [{ of: "prices", to: "bakery" }, { of: "wages", to: "money" }, { of: "newsletter", to: "writing" }] },
  { id: "s8", kind: "several", text: "Thanks for yesterday!\nThe question about the Nile has the wrong answer.\nThe garden needs a plan for spring, with what to buy.", parts: [{ of: "Nile", to: "quiz" }, { of: "garden", to: "home" }] },
  { id: "s9", kind: "several", unseen: true, text: "- pick-up times on Sundays: 9 to 12\n- the kitchen: take the oak floor\n- timer: 20 seconds, not 30", parts: [{ of: "Sundays", to: "bakery" }, { of: "oak", to: "home" }, { of: "20 seconds", to: "quiz" }] },
  { id: "s10", kind: "several", text: "Send the students the exercise for Saturday, then write a short post on the blog about it", parts: [{ of: "students", to: "course" }, { of: "post", to: "writing" }] },

  // A word points to one group, the work is another's.
  { id: "w1", kind: "looks-wrong", text: "The bakery's new helper starts on Monday, she needs to be in the payroll", parts: [{ of: "payroll", to: "money" }] },
  { id: "w2", kind: "looks-wrong", text: "Add twenty questions about bread and baking to the quiz", parts: [{ of: "bread", to: "quiz" }] },
  { id: "w3", kind: "looks-wrong", unseen: true, text: "The newsletter should say that the web shop is closed over Easter.", parts: [{ of: "Easter", to: "writing" }] },
  { id: "w4", kind: "looks-wrong", text: "Счёт от фотостудии за аренду зала пришёл второй раз, оплатить только один", parts: [{ of: "аренду", to: "money" }] },
  { id: "w5", kind: "looks-wrong", text: "Lesson 6: use the photos of our kitchen as the example for bad light", parts: [{ of: "Lesson 6", to: "course" }] },
  { id: "w6", kind: "looks-wrong", unseen: true, text: "Напиши в блог про то, как мы ремонтировали кухню", parts: [{ of: "блог", to: "writing" }] },
  { id: "w7", kind: "looks-wrong", text: "The web shop sends the invoice to the customer without the tax number", parts: [{ of: "tax number", to: "bakery" }] },
  { id: "w8", kind: "looks-wrong", text: "Put Tim's birthday in the calendar and order nothing from the bakery this time, he wants a bought cake", parts: [{ of: "birthday", to: "home" }, { of: "bought cake", to: "home" }] },
  { id: "w9", kind: "looks-wrong", unseen: true, text: "The backup leaves out the question bank, it has to be in there", parts: [{ of: "question bank", to: "tools" }] },

  // A question about a group is that group's, also when a list seems to answer it.
  { id: "q1", kind: "about-a-group", text: "How far is the timer for each round?", parts: [{ of: "timer", to: "quiz" }] },
  { id: "q2", kind: "about-a-group", text: "What did the work on the web shop cost this week?", parts: [{ of: "cost", to: "bakery" }] },
  { id: "q3", kind: "about-a-group", unseen: true, text: "Почему зарплаты за праздники ещё не готовы?", parts: [{ of: "зарплаты", to: "money" }] },
  { id: "q4", kind: "about-a-group", text: "Готов ли пост про закваску?", parts: [{ of: "закваску", to: "writing" }] },
  { id: "q5", kind: "about-a-group", unseen: true, text: "What is planned next for the student site?", parts: [{ of: "planned", to: "course" }] },
  { id: "q6", kind: "about-a-group", text: "Is anybody working on the garden? And in which folder do I keep the notes for good?", parts: [{ of: "garden", to: "home" }, { of: "which folder", me: "talk" }] },

  // A project that no group has.
  { id: "g1", kind: "no-group", text: "In the Boat project, the list of repairs is out of date, make a new one.", parts: [{ of: "repairs", ask: [], says: "Boat" }] },
  { id: "g2", kind: "no-group", unseen: true, text: "Заведи в проекте Boat список покупок", parts: [{ of: "покупок", ask: [], says: "Boat" }] },

  // For the First Mate, with something to look up or to write down.
  { id: "m1", kind: "no-request", text: "What do I keep in the Archive folder?", parts: [{ of: "Archive", me: "talk" }] },
  { id: "m2", kind: "no-request", text: "How do all my groups stand?", parts: [{ of: "groups", me: "talk" }] },
  { id: "m3", kind: "no-request", text: "Запомни обо мне: по пятницам я не работаю", parts: [{ of: "пятницам", me: "talk", changes: ["CAPTAIN.md"] }] },
  { id: "m4", kind: "no-request", unseen: true, text: "Add to WORKSPACE.md that Archive is only for old invoices.", parts: [{ of: "invoices", me: "talk", changes: ["WORKSPACE.md"] }] },
  { id: "m5", kind: "clear", text: "Remember to back up the question bank tonight", parts: [{ of: "back up", to: "tools" }] },
  { id: "m6", kind: "no-request", unseen: true, text: "Какие папки есть в рабочем пространстве и что в них?", parts: [{ of: "папки", me: "talk" }] },

  // Nothing for a group.
  { id: "n1", kind: "no-request", text: "Which group has the wages?", parts: [{ of: "wages", me: "talk" }] },
  { id: "n2", kind: "no-request", text: "Спасибо, на сегодня всё!", parts: [{ of: "Спасибо", me: "greeting" }] },
  { id: "n3", kind: "no-request", unseen: true, text: "Good morning", parts: [{ of: "morning", me: "greeting" }] },
  { id: "n4", kind: "no-request", text: "Кто у нас занимается рассылкой?", parts: [{ of: "рассылкой", me: "talk" }] },
  { id: "n5", kind: "no-request", unseen: true, text: "What can you do?", parts: [{ of: "What", me: "talk" }] },
  { id: "n6", kind: "no-request", text: "How many people live in Portugal?", parts: [{ of: "Portugal", me: "talk" }] },

  // To talk about, or to be done.
  { id: "i1", kind: "idea", text: "Maybe we should make the shop's button blue", parts: [{ of: "blue", me: "talk" }] },
  { id: "i2", kind: "idea", text: "What do you think about a cake of the month for the web shop?", parts: [{ of: "cake", me: "talk" }] },
  { id: "i3", kind: "idea", text: "Would a group of its own for the boat make sense, or does it fit Home?", parts: [{ of: "boat", me: "talk" }] },
  { id: "i4", kind: "idea", text: "Подумываю перевести блог на английский. Стоит ли?", parts: [{ of: "английский", me: "talk" }] },
  { id: "i5", kind: "idea", text: "I wonder if a second timer in the quiz would only confuse people.", parts: [{ of: "timer", me: "talk" }] },
  { id: "i6", kind: "idea", text: "What came out of R-3?", mentioned: R3, parts: [{ of: "R-3", me: "talk" }] },
  { id: "i7", kind: "idea", text: "Do the same as in R-3 for the student site", mentioned: R3, parts: [{ of: "student site", to: "course" }] },
  { id: "i8", kind: "idea", text: "The buttons in the web shop are hard to see in the sun. I'd like them darker, that might sell more.", parts: [{ of: "darker", to: "bakery" }] },
  { id: "i9", kind: "idea", text: "The basket still forgets its content. And maybe we should let people order by phone?", parts: [{ of: "basket", to: "bakery" }, { of: "phone", me: "talk" }] },
  { id: "i10", kind: "idea", text: "Может, нам пора завести отдельную группу для лодки?", parts: [{ of: "лодки", me: "talk" }] },
  { id: "i11", kind: "idea", text: "How far is the newsletter? And which folder holds what is over?", parts: [{ of: "newsletter", to: "writing" }, { of: "which folder", me: "talk" }] },
  { id: "i12", kind: "idea", text: "I want the till to show the total in big digits, customers keep asking", parts: [{ of: "big digits", to: "bakery" }] },
  { id: "i13", kind: "idea", text: "Хочу, чтобы в викторине можно было пропустить вопрос, по-моему, так веселее", parts: [{ of: "пропустить", to: "quiz" }] },
  { id: "j1", kind: "idea", unseen: true, text: "Maybe we should close the student site in summer.", parts: [{ of: "summer", me: "talk" }] },
  { id: "j2", kind: "idea", unseen: true, text: "Thinking out loud: the blog and the newsletter could become one thing.", parts: [{ of: "one thing", me: "talk" }] },
  { id: "j3", kind: "idea", unseen: true, text: "Как думаешь, не убрать ли из магазина оплату картой?", parts: [{ of: "картой", me: "talk" }] },
  { id: "j4", kind: "idea", unseen: true, text: "Does it make sense to sell photo prints in the web shop?", parts: [{ of: "prints", me: "talk" }] },
  { id: "j5", kind: "idea", unseen: true, text: "Please add a skip button to the quiz, I think it would be more fun that way", parts: [{ of: "skip", to: "quiz" }] },
  { id: "j6", kind: "idea", unseen: true, text: "Why was R-3 sent back?", mentioned: R3, parts: [{ of: "R-3", me: "talk" }] },
  { id: "j7", kind: "idea", unseen: true, text: "The same as R-3 for the invoices, please", mentioned: R3, parts: [{ of: "invoices", to: "money" }] },
  { id: "j8", kind: "idea", unseen: true, text: "Can the wages be split into two payments?", parts: [{ of: "wages", to: "money" }] },
  { id: "j9", kind: "idea", unseen: true, text: "Куда лучше положить бабушкины рецепты, в какую группу?", parts: [{ of: "рецепты", me: "talk" }] },
  { id: "j10", kind: "idea", unseen: true, text: "Snapper names the pictures wrongly. What if it sorted them by place too? Just an idea for now.", parts: [{ of: "wrongly", to: "tools" }, { of: "by place", me: "talk" }] },
  { id: "j11", kind: "idea", unseen: true, text: "What if the night backup ran at noon instead?", parts: [{ of: "noon", me: "talk" }] },
  { id: "j12", kind: "idea", unseen: true, text: "Мне не нравится цвет кнопок в приложении с вопросами, сделай их зелёными", parts: [{ of: "зелёными", to: "quiz" }] },

  // What was said before decides.
  { id: "f1", kind: "follow-up", text: "And the same for the cities", latest: [SENT], parts: [{ of: "cities", to: "quiz" }] },
  { id: "f2", kind: "follow-up", text: "The quiz app, of course", questions: [COLOURS], parts: [], answers: { question: "colours", to: "quiz" } },
  { id: "f3", kind: "follow-up", unseen: true, text: "На курс", questions: [SIGN_UP], parts: [], answers: { question: "sign-up", to: "course" } },
  { id: "f4", kind: "follow-up", text: "The web shop. Only on phones though. And water the garden plan down to one page.", questions: [COLOURS], parts: [{ of: "garden", to: "home" }], answers: { question: "colours", to: "bakery" } },
  { id: "f5", kind: "follow-up", text: "The till is wrong by one cent since today", questions: [COLOURS], parts: [{ of: "till", to: "bakery" }] },
  { id: "f6", kind: "follow-up", unseen: true, text: "The oven timer in the recipes shows Fahrenheit", latest: [SENT], parts: [{ of: "Fahrenheit", to: "bakery" }] },
  { id: "f7", kind: "follow-up", unseen: true, text: "Ещё одно: зарплату Анне пересчитай, она работала в субботу", latest: [SENT], parts: [{ of: "Анне", to: "money" }] },
];

export const messages = (unseen: boolean): readonly Sample[] => SAMPLES.filter((each) => (each.unseen === true) === unseen);
