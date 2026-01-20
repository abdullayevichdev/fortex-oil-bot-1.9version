// Script to clear pending updates
const https = require('https');
require('dotenv').config();

const token = process.env.BOT_TOKEN;

function clearUpdates() {
  const url = `https://api.telegram.org/bot${token}/getUpdates?offset=-1&limit=1`;
  
  https.get(url, (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
      try {
        const result = JSON.parse(data);
        if (result.ok && result.result.length > 0) {
          const lastUpdateId = result.result[result.result.length - 1].update_id;
          const clearUrl = `https://api.telegram.org/bot${token}/getUpdates?offset=${lastUpdateId + 1}&limit=1`;
          
          https.get(clearUrl, (res2) => {
            let data2 = '';
            res2.on('data', chunk => data2 += chunk);
            res2.on('end', () => {
              console.log('✅ Eski xabarlar tozalandi!');
              console.log('Endi botni ishga tushiring: node bot.js');
            });
          });
        } else {
          console.log('✅ Tozalanadigan xabar yo\'q!');
        }
      } catch (err) {
        console.error('Xato:', err.message);
      }
    });
  });
}

clearUpdates();
