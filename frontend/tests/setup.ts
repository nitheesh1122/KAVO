import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// TEST-1: the default 1 s wait for findBy*/waitFor flakes on a loaded machine
// and when a lazily loaded page is transformed on first use. Assertions still
// pass as soon as the UI matches; this only raises the ceiling.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
