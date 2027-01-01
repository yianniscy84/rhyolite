import '@testing-library/jest-dom/vitest';
import { beforeAll } from 'vitest';
import i18n, { setAppLanguage } from '../i18n';

beforeAll(async () => {
  setAppLanguage('en');
  await i18n.changeLanguage('en');
});
