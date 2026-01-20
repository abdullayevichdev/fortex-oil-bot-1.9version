/**
 * 🛢️ Fortex OIL Service Bot - Mukammal Versiya
 */

const TelegramBot = require('node-telegram-bot-api');
const {
  BOT_TOKEN,
  ADMIN_CODE,
  MAIN_KEYBOARD,
  CANCEL_KEYBOARD,
  STATES,
  COMMON_OIL_TYPES,
  DEFAULT_COVERAGE_OPTIONS
} = require('./config');
const db = require('./database');
const utils = require('./utils');
const cron = require('node-cron');

db.initDatabase();

const bot = new TelegramBot(BOT_TOKEN, { 
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10
    }
  }
});

// Error handling - MUST be right after bot creation
bot.on('polling_error', (error) => {
  console.error('⚠️ Polling xato:', error.code);
  if (error.code !== 'ETELEGRAM') {
    console.error('Xato:', error.message);
  }
  // Bot continues running
});

bot.on('error', (error) => {
  console.error('⚠️ Bot xato:', error.code);
});

const conversations = new Map();
const reminders = new Map();

const ADMIN_PANEL_KEYBOARD = {
  resize_keyboard: true,
  keyboard: [
    ['💳 Nasiya Savdo qo‘shish'],
    ['📋 Nasiya Savdochilar ro‘yhati'],
    ['🔙 Asosiy menyuga qaytish']
  ]
};

const NASIYA_KEYBOARD = {
  resize_keyboard: true,
  keyboard: [['❌ Bekor qilish']]
};

function getConv(chatId) {
  if (!conversations.has(chatId)) {
    conversations.set(chatId, { state: STATES.NONE, data: {} });
  }
  return conversations.get(chatId);
}

function clearConv(chatId) {
  conversations.delete(chatId);
}

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;

  const startMessage = `
👋 **Assalomu alaykum Fortex OIL kompaniyasining ishchisi Asrorbek!** 💪

🛢️ **Fortex OIL Service Bot** ga xush kelibsiz!

Men sizga mijozlarni qayd etish va moy almashtirishni boshqarishda yordam beraman. Har bir xizmat tez, aniq va professional! 🚗💨

📋 **Quyidagi variantlardan birini tanlang:**
  `;

  await bot.sendMessage(chatId, startMessage, {
    parse_mode: 'Markdown',
    reply_markup: MAIN_KEYBOARD
  });
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const inputText = msg.text?.trim();

  if (!inputText || inputText.startsWith('/')) return;

  const conv = getConv(chatId);

  if (conv.state === 'ADMIN_CODE') {
    if (inputText === ADMIN_CODE) {
      conv.state = STATES.NONE;
      return bot.sendMessage(chatId, '🔐 **Admin Panelga xush kelibsiz!**', {
        parse_mode: 'Markdown',
        reply_markup: ADMIN_PANEL_KEYBOARD
      });
    } else {
      return bot.sendMessage(chatId, '❌ Noto‘g‘ri kod. Qayta urinib ko‘ring.', {
        reply_markup: CANCEL_KEYBOARD
      });
    }
  }

  if (inputText === '💳 Nasiya Savdo qo‘shish') {
    conv.state = 'NASIYA_NAME';
    conv.data = { type: 'nasiya' };
    return bot.sendMessage(chatId, '📝 **Nasiya mijoz ismini kiriting:**', {
      parse_mode: 'Markdown',
      reply_markup: NASIYA_KEYBOARD
    });
  }

  if (inputText === '📋 Nasiya Savdochilar ro‘yhati') {
    return viewNasiyaList(chatId);
  }

  if (inputText === '🔙 Asosiy menyuga qaytish') {
    conv.state = STATES.NONE;
    return bot.sendMessage(chatId, '🔙 Asosiy menyuga qaytdingiz!', {
      reply_markup: MAIN_KEYBOARD
    });
  }

  if (inputText === '➕ Mijoz qo‘shish') {
    conv.state = STATES.NAME;
    conv.data = { type: 'normal' };
    return bot.sendMessage(chatId, '📝 **Mijozning to‘liq ismini kiriting:**', {
      parse_mode: 'Markdown',
      reply_markup: CANCEL_KEYBOARD
    });
  }

  if (inputText === '📂 Eski mijozlar') {
    return viewAllCustomers(chatId);
  }

  if (inputText === '📊 Statistika') {
    return showStatistics(chatId);
  }

  if (inputText === '❓ Yordam') {
    return sendHelp(chatId);
  }

  if (inputText === '🔐 Admin Panel') {
    conv.state = 'ADMIN_CODE';
    return bot.sendMessage(chatId, '🔐 **Admin Panel kodi:**', {
      reply_markup: CANCEL_KEYBOARD
    });
  }

  if (inputText === '❌ Bekor qilish') {
    clearConv(chatId);
    return bot.sendMessage(chatId, '❌ Bekor qilindi.', {
      reply_markup: MAIN_KEYBOARD
    });
  }

  switch (conv.state) {
    case STATES.NAME:
    case 'NASIYA_NAME':
      return handleName(chatId, inputText);
    case STATES.KM:
      return handleKm(chatId, inputText);
    case STATES.COVERAGE:
      return handleCoverageInput(chatId, inputText);
    case STATES.OIL:
      return handleOilInput(chatId, inputText);
    case 'NASIYA_DEBT':
      return handleNasiyaDebt(chatId, inputText);
  }
});

async function handleName(chatId, inputText) {
  if (inputText.length < 3) {
    return bot.sendMessage(chatId, '⚠️ Ism qisqa. To‘liq kiriting.');
  }

  const conv = getConv(chatId);
  conv.data.name = inputText.trim();

  conv.state = STATES.KM;
  await bot.sendMessage(chatId, '🚗 **Hozirgi kilometrni kiriting:**', {
    parse_mode: 'Markdown',
    reply_markup: CANCEL_KEYBOARD
  });
}

async function handleKm(chatId, inputText) {
  const km = utils.parseKmInput(inputText);
  if (!km || km <= 0) {
    return bot.sendMessage(chatId, '⚠️ Noto‘g‘ri km. Masalan: 50000');
  }

  const conv = getConv(chatId);
  conv.data.currentKm = km;
  conv.state = STATES.COVERAGE;

  const keyboard = DEFAULT_COVERAGE_OPTIONS.map(v => [{ text: `${utils.formatNumber(v)} km`, callback_data: `cov_${v}` }]);
  keyboard.push([{ text: '✏️ Boshqa', callback_data: 'cov_custom' }]);

  const kmMessage = `✅ Hozirgi km: **${utils.formatNumber(km)} km**\n\n⛽ **Qamrov necha km?**`;
  await bot.sendMessage(chatId, kmMessage, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function handleCoverageInput(chatId, inputText) {
  const km = utils.parseKmInput(inputText);
  if (!km || km < 1000 || km > 50000) {
    return bot.sendMessage(chatId, '⚠️ 1000–50000 km orasida kiriting');
  }
  await handleCoverage(chatId, km);
}

async function handleCoverage(chatId, value) {
  const conv = getConv(chatId);
  conv.data.coverageKm = value;
  conv.state = STATES.OIL;

  const keyboard = COMMON_OIL_TYPES.slice(0, 8).map(oil => [{ text: oil, callback_data: `oil_${oil}` }]);
  keyboard.push([{ text: '✏️ Boshqa moy', callback_data: 'oil_custom' }]);

  const coverageMessage = `✅ Qamrov: **${utils.formatNumber(value)} km**\n\n🛢️ **Moy turi?**`;
  await bot.sendMessage(chatId, coverageMessage, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function handleOilInput(chatId, inputText) {
  if (inputText.length < 3) {
    return bot.sendMessage(chatId, '⚠️ Moy turini to‘liq kiriting');
  }
  await handleOil(chatId, inputText.trim());
}

async function handleOil(chatId, oilType) {
  const conv = getConv(chatId);
  conv.data.oilType = oilType;

  if (conv.data.type === 'nasiya') {
    conv.state = 'NASIYA_DEBT';
    return bot.sendMessage(chatId, '💳 **Qarz summasini kiriting (so‘mda):**', {
      parse_mode: 'Markdown',
      reply_markup: NASIYA_KEYBOARD
    });
  }

  const nextKm = utils.calculateNextService(conv.data.currentKm, conv.data.coverageKm);

  const serviceSummary = `
📋 **Xizmat xulosasi** 📋

👤 **Mijoz:** ${conv.data.name}
🚗 **Hozirgi km:** ${utils.formatNumber(conv.data.currentKm)} km
🛢️ **Moy turi:** ${oilType}
⛽ **Qamrov:** ${utils.formatNumber(conv.data.coverageKm)} km
📅 **Keyingi xizmat:** ${utils.formatNumber(nextKm)} km

✅ **Tasdiqlaysizmi?**
  `;

  const keyboard = [
    [{ text: '✅ Ha, saqlash', callback_data: 'save_service' }],
    [{ text: '❌ Bekor qilish', callback_data: 'cancel_service' }]
  ];

  conv.state = STATES.CONFIRM;
  await bot.sendMessage(chatId, serviceSummary, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function handleNasiyaDebt(chatId, inputText) {
  const debt = parseInt(inputText.replace(/[^0-9]/g, ''));
  if (isNaN(debt) || debt <= 0) {
    return bot.sendMessage(chatId, '⚠️ To‘g‘ri summa kiriting (raqamlar)');
  }

  const conv = getConv(chatId);
  conv.data.debt = debt;

  const nextKm = utils.calculateNextService(conv.data.currentKm, conv.data.coverageKm);

  const nasiyaSummary = `
📋 **Nasiya savdo xulosasi** 📋

👤 **Mijoz:** ${conv.data.name}
🚗 **Hozirgi km:** ${utils.formatNumber(conv.data.currentKm)} km
🛢️ **Moy turi:** ${conv.data.oilType}
⛽ **Qamrov:** ${utils.formatNumber(conv.data.coverageKm)} km
📅 **Keyingi xizmat:** ${utils.formatNumber(nextKm)} km
💳 **Qarz:** ${utils.formatNumber(debt)} so‘m

✅ **Tasdiqlaysizmi?**
  `;

  const keyboard = [
    [{ text: '✅ Ha, saqlash', callback_data: 'save_nasiya' }],
    [{ text: '❌ Bekor qilish', callback_data: 'cancel_service' }]
  ];

  conv.state = STATES.CONFIRM;
  await bot.sendMessage(chatId, nasiyaSummary, {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function saveService(chatId) {
  const conv = getConv(chatId);

  try {
    let customerId = conv.data.customerId;
    if (!customerId) {
      customerId = await db.addCustomer(conv.data.name);
    }

    const carId = await db.addCar(customerId);

    await db.addService(carId, conv.data.currentKm, conv.data.coverageKm, conv.data.oilType);

    const nextKm = utils.calculateNextService(conv.data.currentKm, conv.data.coverageKm);

    const reminderData = {
      chatId,
      name: conv.data.name,
      nextKm,
      oilType: conv.data.oilType,
      stopReminder: false
    };
    reminders.set(carId, reminderData);

    const serviceSuccess = `
🎉 **Xizmat saqlandi!** 🎉

👤 ${conv.data.name}
🚗 ${utils.formatNumber(conv.data.currentKm)} km → ${utils.formatNumber(nextKm)} km
🛢️ ${conv.data.oilType}

💪 Ajoyib ish!
    `;

    clearConv(chatId);
    await bot.sendMessage(chatId, serviceSuccess, {
      parse_mode: 'Markdown',
      reply_markup: MAIN_KEYBOARD
    });

  } catch (err) {
    console.error('Xato:', err);
    await bot.sendMessage(chatId, '⚠️ Xato yuz berdi.');
  }
}

async function saveNasiya(chatId) {
  const conv = getConv(chatId);

  try {
    let customerId = conv.data.customerId;
    if (!customerId) {
      customerId = await db.addCustomer(conv.data.name);
    }

    const carId = await db.addCar(customerId);

    await db.addNasiya(carId, conv.data.currentKm, conv.data.coverageKm, conv.data.oilType, conv.data.debt);

    const nextKm = utils.calculateNextService(conv.data.currentKm, conv.data.coverageKm);

    const reminderData = {
      chatId,
      name: conv.data.name,
      nextKm,
      oilType: conv.data.oilType,
      stopReminder: false
    };
    reminders.set(carId, reminderData);

    const nasiyaSuccess = `
🎉 **Nasiya saqlandi!** 🎉

👤 ${conv.data.name}
🚗 ${utils.formatNumber(conv.data.currentKm)} km → ${utils.formatNumber(nextKm)} km
🛢️ ${conv.data.oilType}
💳 **Qarz:** ${utils.formatNumber(conv.data.debt)} so'm

⏳ Ro'yxatda turadi!
    `;

    clearConv(chatId);
    await bot.sendMessage(chatId, nasiyaSuccess, {
      parse_mode: 'Markdown',
      reply_markup: ADMIN_PANEL_KEYBOARD
    });

  } catch (err) {
    console.error('Nasiya xato:', err);
    await bot.sendMessage(chatId, '⚠️ Xato yuz berdi.');
  }
}

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  await bot.answerCallbackQuery(query.id);

  const conv = getConv(chatId);

  if (data.startsWith('cust_')) {
    const cid = data.split('_')[1];
    const cust = await db.getCustomer(cid);
    if (cust) {
      conv.data.customerId = cid;
      conv.data.name = cust.name;
      conv.data.type = 'normal';
      conv.state = STATES.KM;
      return bot.sendMessage(chatId, '🚗 **Hozirgi kilometrni kiriting:**', {
        parse_mode: 'Markdown',
        reply_markup: CANCEL_KEYBOARD
      });
    } else {
      return bot.sendMessage(chatId, '⚠️ Mijoz topilmadi.', {
        reply_markup: MAIN_KEYBOARD
      });
    }
  }

  if (data === 'new_cust') {
    conv.state = STATES.KM;
    return bot.sendMessage(chatId, '🚗 **Hozirgi kilometrni kiriting:**', {
      parse_mode: 'Markdown',
      reply_markup: CANCEL_KEYBOARD
    });
  }

  if (data.startsWith('cov_')) {
    if (data === 'cov_custom') {
      conv.state = STATES.COVERAGE;
      return bot.sendMessage(chatId, '✏️ Necha km?');
    }
    const val = parseInt(data.split('_')[1]);
    return handleCoverage(chatId, val);
  }

  if (data.startsWith('oil_')) {
    if (data === 'oil_custom') {
      conv.state = STATES.OIL;
      return bot.sendMessage(chatId, '✏️ Moy turini kiriting:');
    }
    const oil = data.substring(4);
    return handleOil(chatId, oil);
  }

  if (data === 'save_service') {
    return saveService(chatId);
  }

  if (data === 'save_nasiya') {
    return saveNasiya(chatId);
  }

  if (data === 'cancel_service') {
    clearConv(chatId);
    return bot.sendMessage(chatId, '❌ Bekor qilindi.', { reply_markup: MAIN_KEYBOARD });
  }

  if (data === 'refresh_stats') {
    return showStatistics(chatId);
  }

  if (data === 'reminder_yes') {
    for (const [carId, info] of reminders.entries()) {
      if (info.chatId === chatId && !info.stopReminder) {
        reminders.set(carId, { ...info, stopReminder: true });
        break;
      }
    }
    await bot.sendMessage(chatId, '✅ Rahmat! Tez orada kutamiz! 🚗');
  }

  if (data === 'reminder_no') {
    await bot.sendMessage(chatId, '🙂 Yaxshi, keyingi haftada eslatamiz!');
  }

  if (data.startsWith('nasiya_paid_')) {
    const id = data.split('_')[2];
    try {
      await db.deleteNasiya(id);
      await bot.sendMessage(chatId, '✅ Qarz to\'landi va o\'chirildi!');
      await viewNasiyaList(chatId);
    } catch (err) {
      console.error('Nasiya o\'chirish xatosi:', err);
      await bot.sendMessage(chatId, '⚠️ Xato yuz berdi.');
    }
  }
});

async function viewNasiyaList(chatId) {
  try {
    const list = await db.getAllNasiya();

    if (list.length === 0) {
      return bot.sendMessage(chatId, '📋 Nasiya yo‘q', {
        reply_markup: ADMIN_PANEL_KEYBOARD
      });
    }

    let message = `💳 **Nasiya ro‘yhati** (${list.length} ta)\n\n`;
    const keyboard = [];

    for (const n of list) {
      const nextKm = n.current_km + n.coverage_km;
      message += `👤 **${n.name}**\n`;
      message += `🚗 ${utils.formatNumber(n.current_km)} → ${utils.formatNumber(nextKm)} km\n`;
      message += `🛢️ ${n.oil_type}\n`;
      message += `💳 ${utils.formatNumber(n.debt)} so‘m\n\n`;

      keyboard.push([{
        text: `✅ ${n.name} to‘ladi`,
        callback_data: `nasiya_paid_${n.id}`
      }]);
    }

    await bot.sendMessage(chatId, message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    await bot.sendMessage(chatId, '⚠️ Xato');
  }
}

async function viewAllCustomers(chatId) {
  try {
    const customers = await db.getRecentCustomers(20);
    if (customers.length === 0) {
      return bot.sendMessage(chatId, '📂 Mijoz yo‘q', {
        reply_markup: MAIN_KEYBOARD
      });
    }

    let message = `📂 **Mijozlar** (${customers.length} ta)\n\n`;
    const keyboard = [];

    for (const c of customers) {
      const carCount = c.car_count || 0;
      message += `👤 **${c.name}** 🚗 ${carCount} ta\n\n`;
      keyboard.push([{ text: `👤 ${c.name}`, callback_data: `cust_${c.customer_id}` }]);
    }

    await bot.sendMessage(chatId, message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    await bot.sendMessage(chatId, '⚠️ Xato');
  }
}

async function showStatistics(chatId) {
  try {
    const stats = await db.getTodayStats();

    const statsMessage = `
📊 **Bugun**

🚗 **Xizmat:** ${stats.totalServices} ta
🛢️ **Eng ko‘p moy:** ${stats.mostUsedOil}

💪 Davom eting!
    `;

    const keyboard = [[{ text: '🔄 Yangilash', callback_data: 'refresh_stats' }]];

    await bot.sendMessage(chatId, statsMessage, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
  } catch (err) {
    await bot.sendMessage(chatId, '⚠️ Xato');
  }
}

async function sendHelp(chatId) {
  const helpMessage = `
❓ **Yordam**

➕ Mijoz qo‘shish
📂 Eski mijozlar
📊 Statistika

🔐 Admin Panel (kod 1980)

Omad!
  `;

  await bot.sendMessage(chatId, helpMessage, { parse_mode: 'Markdown', reply_markup: MAIN_KEYBOARD });
}

async function sendWeeklyReminders() {
  const phrases = [
    '⏰ {name}! Moy vaqti yaqinlashmoqda — {nextKm} km',
    '🛢️ Salom {name}! {oilType} moyingiz {nextKm} km ga yetishi kerak',
    '🚨 Eslatma {name}! Keyingi xizmat: {nextKm} km',
    '👋 {name}, moy almashtirish vaqti keldi mi?'
  ];

  for (const [carId, info] of reminders.entries()) {
    if (info.stopReminder) continue;

    const phrase = phrases[Math.floor(Math.random() * phrases.length)]
      .replace('{name}', info.name)
      .replace('{nextKm}', utils.formatNumber(info.nextKm))
      .replace('{oilType}', info.oilType);

    const keyboard = [
      [{ text: '✅ Ha, tez orada boraman', callback_data: 'reminder_yes' }],
      [{ text: '❌ Yo‘q, hali', callback_data: 'reminder_no' }]
    ];

    try {
      await bot.sendMessage(info.chatId, phrase, {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (err) {
      reminders.delete(carId);
    }
  }
}

cron.schedule('0 10 * * 1,3,5', sendWeeklyReminders);

console.log('🚀 Bot ishga tushdi! Barcha funksiyalar faol!');