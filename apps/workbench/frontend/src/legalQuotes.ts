/** 法律格言：模块加载时随机一次，打开 APP 换一条 */

export interface LegalQuote {
  text: string;
  source: string;
}

export const LEGAL_QUOTES: LegalQuote[] = [
  { text: '法者，天下之程式也，万事之仪表也。', source: '《管子》' },
  { text: '徒善不足以为政，徒法不能以自行。', source: '《孟子》' },
  { text: '法不阿贵，绳不挠曲。', source: '《韩非子》' },
  { text: '天下之事，不难于立法，而难于法之必行。', source: '张居正' },
  { text: '国无常强，无常弱。奉法者强则国强，奉法者弱则国弱。', source: '《韩非子》' },
  { text: '立善法于天下，则天下治。', source: '王安石' },
  { text: '法律的生命不在于逻辑，而在于经验。', source: '霍姆斯' },
  { text: '法律必须被信仰，否则它将形同虚设。', source: '伯尔曼' },
];

export const HOME_QUOTE: LegalQuote =
  LEGAL_QUOTES[Math.floor(Math.random() * LEGAL_QUOTES.length)];
