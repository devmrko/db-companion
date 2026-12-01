import {t} from './i18n.mjs';
export const seconds=value=>t('aitest.progress.seconds','{0}초',(Math.max(0,Number(value)||0)/1000).toFixed(2));
