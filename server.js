// 数形 · 数学题可视化 —— 启动本地服务
import os from 'node:os';
import { createApp } from './src/app.js';
import { config, endpoint, isLocalEndpoint } from './src/llm.js';
import { t, setLang, detectLang } from './public/lib/i18n.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

// 终端里的启动信息按终端的语言（LC_ALL / LC_MESSAGES / LANG，例如 ja_JP.UTF-8、en_US.UTF-8）；都没设置时仍是中文
const termLangs = [process.env.LC_ALL, process.env.LC_MESSAGES, process.env.LANG].filter((v) => v && !/^(C|POSIX)(\.|$)/i.test(v));
setLang(termLangs.length ? detectLang(termLangs) : 'zh');

createApp().listen(PORT, HOST, () => {
  console.log(t('console.started'));
  console.log(t('console.local', { port: PORT }));
  if (HOST === '0.0.0.0') {
    const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
    if (lan) console.log(t('console.lan', { addr: lan.address, port: PORT }));
    console.log(t('console.lanWarn'));
  }
  console.log(t('console.model', { provider: config.provider, endpoint: endpoint(), model: config.visionModel }));
  if (!isLocalEndpoint()) console.log(t('console.remote'));
  console.log(t('console.stop'));
});
